"""
Shiori.Hub online sidecar: thin HTTP wrapper around AnimeParsers plus a tiny
media proxy. Spawned by the Rust side. Listens on 127.0.0.1 on an OS-assigned
port, prints "PORT=<n>" on stdout, then speaks JSON over POST. Exits when its
stdin closes.

Why the proxy: AniBoom's CDN (ya-ligh*.site) serves manifests and segments
without CORS headers, so the WebView blocks dash.js from fetching them. We
re-emit them under 127.0.0.1 with Access-Control-Allow-Origin: *.
"""
import base64, hashlib, json, os, re, socket, sys, tempfile, threading, time, traceback, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
sys.stderr.reconfigure(encoding="utf-8", line_buffering=True)
# stdout carries only the PORT handshake: the parser library print()s warnings.
HANDSHAKE, sys.stdout = sys.stdout, sys.stderr

import requests
from bs4 import BeautifulSoup
from anime_parsers_ru import AnimegoParser, KodikParser

PARSER = AnimegoParser()
# validate_token=False: this one only decodes links, which needs no token.
KODIK = KodikParser(validate_token=False)
KODIK_API = None  # with a token, for the catalogue lookup
CACHE = {}
MASTERS = {}
POPULAR = ("anilibria", "dreamcast", "anidub", "studioband", "shiza", "jam", "anistar", "animevost")
LOCK = threading.Lock()
PORT = None  # set once the server is up, used to build proxied URLs

def kodik_api(mal_id):
    """Every Kodik release of one title, looked up by MyAnimeList id, so no name matching."""
    global KODIK_API
    for attempt in (1, 2):
        try:
            if KODIK_API is None:
                KODIK_API = KodikParser(token=KodikParser.get_token(), validate_token=False)
            return KODIK_API.api_request("search", {"shikimori_id": int(mal_id)},
                                         {"with_episodes": "true", "limit": 100})["results"]
        except Exception:
            KODIK_API = None  # the public token rotates: fetch a fresh one once
            if attempt == 2:
                raise

def load(mal_id):
    hit = CACHE.get(mal_id)
    if hit and time.time() - hit["at"] < 600:
        return hit
    dubs, meta = {}, {}
    for r in kodik_api(mal_id):
        tr = r["translation"]
        d = dubs.setdefault(str(tr["id"]), {"id": str(tr["id"]), "label": tr["title"], "type": tr["type"], "links": {}})
        seasons = r.get("seasons") or {}
        for season, data in seasons.items():
            if season == "0" and len(seasons) > 1:
                continue  # specials
            for num, link in (data.get("episodes") or {}).items():
                if num.isdigit() and int(num) > 0:
                    d["links"][int(num)] = link
        if not seasons:
            d["links"][1] = r["link"]  # a film
        names = [r.get("title") or "", *(r.get("other_title") or "").split(" / ")]
        meta = {"orig": r.get("title_orig"), "year": r.get("year"),
                "names": {_plain(re.sub(r"\[.*?\]", "", n)) for n in names} - {""}}
    # Among equally complete dubs the best known studios go first.
    rank = lambda d: next((i for i, n in enumerate(POPULAR) if n in _plain(d["label"])), len(POPULAR))
    ordered = sorted((d for d in dubs.values() if d["links"]),
                     key=lambda d: (d["type"] != "voice", -len(d["links"]), rank(d), d["label"].lower()))
    CACHE[mal_id] = {"at": time.time(), "dubs": ordered, **meta}
    return CACHE[mal_id]

def sources(mal_id):
    return [{"id": d["id"], "label": d["label"], "type": d["type"], "episodes": sorted(d["links"])}
            for d in load(mal_id)["dubs"]]

def _plain(text):
    return re.sub(r"[\W_]+", "", (text or "").lower().replace(".tv", "").replace("ё", "е"))

def _aniboom(data, label, episode):
    """AniBoom goes up to 1080p where Kodik stops at 720p. Used only on an exact title and year match."""
    if episode > 100 or not data.get("orig"):  # AnimeGO lists no further
        return None
    hit = next((h for h in PARSER.search(data["orig"])
                if _plain(h.get("title")) in data["names"] and h.get("year") == data["year"]), None)
    if not hit:
        return None
    for v in PARSER.get_voices(hit["id"], episode).get("voices", []):
        if v["player"] == "AniBoom" and _plain(v["label"]) == _plain(label):
            return _as_stream(PARSER.aniboom_get_stream(v["embed"]), "AniBoom")

def resolve(mal_id, translation_id, episode):
    data = load(mal_id)
    episode = int(episode)
    dub = next((d for d in data["dubs"] if d["id"] == str(translation_id)), None)
    if not dub or episode not in dub["links"]:
        raise RuntimeError("цієї серії немає в обраній озвучці")
    try:
        better = _aniboom(data, dub["label"], episode)
        if better:
            return better
    except Exception:
        traceback.print_exc()
    try:
        link = dub["links"][episode]
        url = _kodik_stream("https:" + link if link.startswith("//") else link)
        return {"url": url, "kind": "hls", "player": "Kodik"}
    except Exception:
        traceback.print_exc()
    raise RuntimeError("немає відтворюваного потоку для цієї озвучки")

def _kodik_stream(embed_url):
    """Read the episode's player page and ask Kodik for its video link. The
    library's embed helpers only understand whole-serial pages."""
    page = requests.get(embed_url, timeout=20).text
    params = json.loads(re.search(r"urlParams = '(.*?)';", page).group(1))
    script = BeautifulSoup(page, "html.parser").find_all("script")[1].get("src")
    field = lambda name: re.search(r"\.%s = '([^']*)'" % name, page).group(1)
    url, top = KODIK._get_link_with_data(field("type"), field("hash"), field("id"), params, script)
    if not url.startswith("http"):
        url = "https:" + url
    base = url.rsplit("/", 1)[0]
    # Each quality is its own playlist; a master playlist lets hls.js switch.
    lines = ["#EXTM3U"]
    for q, width, rate in ((360, 640, 800_000), (480, 854, 1_400_000), (720, 1280, 2_800_000)):
        variant = f"{base}/{q}.mp4:hls:manifest.m3u8"
        # Some old uploads are listed but their files are gone: offer only what answers.
        if q <= top and "#EXTINF" in requests.get(variant, timeout=15).text:
            lines.append(f"#EXT-X-STREAM-INF:BANDWIDTH={rate},RESOLUTION={width}x{q}")
            lines.append(_proxied(variant))
    if len(lines) == 1:
        raise RuntimeError("the source has no video files for this episode")
    key = hashlib.sha1(url.encode()).hexdigest()[:16]
    MASTERS[key] = "\n".join(lines).encode()
    return f"http://127.0.0.1:{PORT}/k/{key}.m3u8"


def _as_stream(s, player):
    url = s["url"]
    return {
        # Every manifest hop goes through our local proxy, so the WebView sees
        # Access-Control-Allow-Origin: * on every request dash.js makes.
        "url": _proxied(url),
        "upstream": url,
        "kind": _kind(url),
        "player": player,
    }


def _proxied(url):
    """Encode the upstream URL's directory as the proxy prefix so relative
    paths inside manifests resolve naturally."""
    assert PORT, "server not initialised yet"
    base, _, name = url.rpartition("/")
    base = base + "/"  # keep the trailing slash in what we encode
    token = base64.urlsafe_b64encode(base.encode()).decode().rstrip("=")
    return f"http://127.0.0.1:{PORT}/m/{token}/{name}"

def _kind(url):
    if re.search(r"\.m3u8(\?|#|$)", url, re.I): return "hls"
    if re.search(r"\.mpd(\?|#|$)",  url, re.I): return "dash"
    if re.search(r"\.mp4(\?|#|$)",  url, re.I): return "mp4"
    return "unknown"

def clip(url):
    """The short video itself (base64) and its caption. TikTok, Shorts and Reels only."""
    host = (urllib.parse.urlparse(url).hostname or "").lower()
    if not url.startswith("https://") or not any(host == s or host.endswith("." + s)
            for s in ("tiktok.com", "youtube.com", "youtu.be", "instagram.com")):
        raise ValueError("unsupported link")
    import yt_dlp  # slow to import, and only link search needs it
    with tempfile.TemporaryDirectory() as tmp:
        opts = {"quiet": True, "no_warnings": True, "noprogress": True, "noplaylist": True,
                "outtmpl": os.path.join(tmp, "clip.%(ext)s"), "max_filesize": 40_000_000, "socket_timeout": 20,
                "allowed_extractors": ["(?i).*tiktok.*", "(?i)youtube", "(?i)instagram.*"],
                # H.264 is what the WebView surely decodes; no ffmpeg here, so a single file.
                "format": "bv*[vcodec^=avc]/b[vcodec^=h264]/bv*[vcodec^=h264]/b", "format_sort": ["res:720"]}
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url)
        files = os.listdir(tmp)
        if not files:
            raise RuntimeError("the video is too large")
        with open(os.path.join(tmp, files[0]), "rb") as f:
            return {"video": base64.b64encode(f.read()).decode(),
                    "caption": info.get("description") or info.get("title") or ""}

def _anixart(path, body=None):
    r = requests.request("POST" if body else "GET", "https://api.anixart.tv/" + path, json=body, timeout=15,
                         headers={"User-Agent": "Shiori.Hub", "Accept": "application/json"})
    r.raise_for_status()
    return r.json()

def popularity(mal_id):
    """{dub id: views in Anixart}, for the dubs we offer. Empty unless the title matches by name and year."""
    with LOCK:
        data = load(mal_id)
    if not data.get("orig"):
        return {}
    known = data["names"] | {_plain(data["orig"])}
    found = _anixart("search/releases/0", {"query": data["orig"], "searchBy": 0}).get("content") or []
    hit = next((c for c in found if str(c.get("year")) == str(data["year"])
                and known & {_plain(c.get(k)) for k in ("title_ru", "title_original", "title_alt")} - {""}), None)
    if not hit:
        return {}
    types = [(_plain(t["name"]), bool(t["is_sub"]), t["view_count"]) for t in _anixart(f"episode/{hit['id']}")["types"]]
    dubs = [(d["id"], _plain(d["label"]), d["type"] != "voice") for d in data["dubs"]]
    out = {}
    # Exact names first, so that "AniDUB" does not take the views of "AniDUB Online".
    for same in (lambda a, b: a == b, lambda a, b: min(len(a), len(b)) >= 6 and (a in b or b in a)):
        for dub, label, sub in dubs:
            if dub not in out:
                t = next((t for t in types if t[1] == sub and same(t[0], label)), None)
                if t:
                    out[dub] = t[2]
                    types.remove(t)
    return out

ACTIONS = {"sources": sources, "resolve": resolve, "clip": clip, "popularity": popularity}
ABS_URL = re.compile(rb"https?://[^\s\"'<>]+")

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):  # silence default access log
        pass

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if self.path.startswith("/m/"):
            return self._proxy()
        if self.path.startswith("/k/"):
            body = MASTERS.get(self.path[3:].removesuffix(".m3u8"))
            if body:
                self.send_response(200); self._cors()
                self.send_header("Content-Type", "application/vnd.apple.mpegurl")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body); return
        self.send_response(404); self._cors(); self.end_headers()

    def do_POST(self):
        if self.path.startswith("/m/"):
            return self._proxy()
        length = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
            action = ACTIONS.get(self.path.strip("/"))
            if not action:
                return self._send(404, {"error": "unknown endpoint"})
            if action in (clip, popularity):  # these must not hold up playback
                result = action(**body)
            else:
                with LOCK:
                    result = action(**body)
            self._send(200, {"ok": True, "data": result})
        except Exception as e:
            traceback.print_exc()
            self._send(200, {"ok": False, "error": str(e)})

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")

    def _send(self, code, obj):
        payload = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def _proxy(self):
        """Route: /m/<b64-of-upstream-dir>/<rest>[?query]. Decode the prefix,
        append the rest, forward to upstream, re-emit with CORS open. Manifests
        get their absolute URLs rewritten so follow-ups also pass through us."""
        tail = self.path[len("/m/"):]
        # Split the first segment off; everything after it is the upstream path.
        if "/" not in tail:
            self.send_response(400); self._cors(); self.end_headers(); return
        token, rest = tail.split("/", 1)
        try:
            base = base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)).decode()
        except Exception:
            self.send_response(400); self._cors(); self.end_headers(); return
        upstream = base + rest  # base already ends in "/"

        req = urllib.request.Request(upstream, method="GET")
        req.add_header("User-Agent", "Mozilla/5.0 Shiori.Hub")
        req.add_header("Referer", "https://aniboom.one/")
        rng = self.headers.get("Range")
        if rng:
            req.add_header("Range", rng)

        try:
            up = urllib.request.urlopen(req, timeout=30)
        except Exception as e:
            self.send_response(502); self._cors(); self.end_headers()
            self.wfile.write(f"upstream error: {e}".encode()); return

        status = up.getcode()
        ctype = (up.headers.get("Content-Type") or "").lower()
        path_only = upstream.lower().rsplit("?", 1)[0]
        is_manifest = (
            "mpd" in ctype or "mpegurl" in ctype or "dash+xml" in ctype
            or path_only.endswith((".mpd", ".m3u8"))
        )
        if is_manifest:
            body = up.read()
            base_prefix = f"http://127.0.0.1:{PORT}/m/{token}/".encode()
            # Rewrite only URLs that point at the same upstream host; we leave
            # schema and schemaLocation URLs (w3.org, standards.iso.org) alone.
            upstream_host = re.escape(urllib.parse.urlparse(upstream).netloc).encode()
            abs_same = re.compile(rb"https?://" + upstream_host + rb"[^\s\"'<>]*")
            def swap(m):
                url = m.group(0).decode()
                nb, _, nf = url.rpartition("/")
                nb += "/"
                tok = base64.urlsafe_b64encode(nb.encode()).rstrip(b"=")
                return b"http://127.0.0.1:" + str(PORT).encode() + b"/m/" + tok + b"/" + nf.encode()
            rewritten = abs_same.sub(swap, body)
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", up.headers.get("Content-Type") or "application/octet-stream")
            self.send_header("Content-Length", str(len(rewritten)))
            # Help dash.js resolve relative paths against our proxy, not the upstream.
            self.send_header("Content-Base", base_prefix.decode())
            self.end_headers()
            self.wfile.write(rewritten); return

        # Media segment: stream through.
        self.send_response(status)
        self._cors()
        for h in ("Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control", "ETag"):
            val = up.headers.get(h)
            if val: self.send_header(h, val)
        self.end_headers()
        try:
            while True:
                chunk = up.read(64 * 1024)
                if not chunk: break
                self.wfile.write(chunk)
        except Exception:
            pass

def _stdin_watcher():
    """When Rust closes the child's stdin (process exit, crash, kill), we quit too."""
    try:
        sys.stdin.read()
    except Exception:
        pass
    os._exit(0)

def main():
    global PORT
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    PORT = server.server_address[1]
    print(f"PORT={PORT}", file=HANDSHAKE, flush=True)
    threading.Thread(target=_stdin_watcher, daemon=True).start()
    server.serve_forever()

if __name__ == "__main__":
    main()
