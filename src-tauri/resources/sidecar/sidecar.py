"""
Shiori.Hub sidecar: downloads short clips with yt-dlp for the search by link.
Spawned by the Rust side. Listens on 127.0.0.1 on an OS-assigned port, prints
"PORT=<n>" on stdout, then speaks JSON over POST. Exits when its stdin closes.
"""
import base64, json, os, sys, tempfile, threading, traceback, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
sys.stderr.reconfigure(encoding="utf-8", line_buffering=True)
# stdout carries only the PORT handshake.
HANDSHAKE, sys.stdout = sys.stdout, sys.stderr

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

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):  # silence default access log
        pass

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
            if self.path != "/clip":
                return self._send(404, {"ok": False, "error": "unknown endpoint"})
            self._send(200, {"ok": True, "data": clip(**body)})
        except Exception as e:
            traceback.print_exc()
            self._send(200, {"ok": False, "error": str(e)})

    def _send(self, code, obj):
        payload = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

def _stdin_watcher():
    """When Rust closes the child's stdin (process exit, crash, kill), we quit too."""
    try:
        sys.stdin.read()
    except Exception:
        pass
    os._exit(0)

def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    print(f"PORT={server.server_address[1]}", file=HANDSHAKE, flush=True)
    threading.Thread(target=_stdin_watcher, daemon=True).start()
    server.serve_forever()

if __name__ == "__main__":
    main()
