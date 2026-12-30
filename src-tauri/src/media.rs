//! Video for the player under an address of our own. The video servers send no CORS headers, so the
//! web view may not read their playlists and segments; a small server on 127.0.0.1 passes them on
//! piece by piece as they arrive, so a slow connection does not look like a dead one.
//!
//! /<key>/m/<base64 of the folder's address>/<file> — a file of a video server
//! /<key>/k/<number>.m3u8                           — a playlist made here
//!
//! The key is new at every start: without it any web page could fetch things through this server.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use std::{
    collections::hash_map::RandomState,
    hash::{BuildHasher, Hasher},
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    sync::{Mutex, OnceLock},
    time::Duration,
};

pub const REFERER: [(&str, &str); 1] = [("Referer", "https://aniboom.one/")];

/// Playlists made here; only the latest ones can still be playing.
static PLAYLISTS: Mutex<(usize, Vec<(usize, String)>)> = Mutex::new((0, Vec::new()));

/// "http://127.0.0.1:<port>/<key>"; the server starts when the first address is needed.
fn base() -> &'static str {
    static BASE: OnceLock<String> = OnceLock::new();
    BASE.get_or_init(|| {
        let key = format!("{:016x}{:016x}", RandomState::new().build_hasher().finish(), RandomState::new().build_hasher().finish());
        let Ok(listener) = TcpListener::bind(("127.0.0.1", 0)) else { return String::new() };
        let port = listener.local_addr().map_or(0, |a| a.port());
        let prefix = format!("/{key}");
        std::thread::spawn(move || for client in listener.incoming().flatten() {
            let prefix = prefix.clone();
            std::thread::spawn(move || serve(client, &prefix));
        });
        format!("http://127.0.0.1:{port}/{key}")
    })
}

/// The folder is a part of our address, so relative links inside a playlist keep working.
pub fn proxied(url: &str) -> String {
    let (folder, file) = url.split_at(url.split(['?', '#']).next().unwrap_or(url).rfind('/').map_or(0, |i| i + 1));
    format!("{}/m/{}/{file}", base(), URL_SAFE_NO_PAD.encode(folder))
}

pub fn playlist(text: String) -> String {
    let mut store = PLAYLISTS.lock().unwrap_or_else(|e| e.into_inner());
    store.0 += 1;
    let id = store.0;
    store.1.push((id, text));
    if store.1.len() > 20 {
        store.1.remove(0);
    }
    format!("{}/k/{id}.m3u8", base())
}

/// Without a length the body ends where the connection does.
fn head(client: &mut TcpStream, status: u16, headers: &[(&str, &str)]) -> std::io::Result<()> {
    let mut text = format!("HTTP/1.1 {status} -\r\nConnection: close\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: *\r\n\
        Access-Control-Allow-Private-Network: true\r\nAccess-Control-Expose-Headers: *\r\n");
    for (name, value) in headers {
        text += &format!("{name}: {value}\r\n");
    }
    client.write_all((text + "\r\n").as_bytes())
}

fn whole(client: &mut TcpStream, status: u16, kind: &str, body: &[u8]) -> std::io::Result<()> {
    head(client, status, &[("Content-Type", kind), ("Content-Length", &body.len().to_string())])?;
    client.write_all(body)
}

/// One request per connection.
fn serve(mut client: TcpStream, prefix: &str) {
    let _ = client.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = client.set_nodelay(true);
    let Ok(copy) = client.try_clone() else { return };
    let mut lines = BufReader::new(copy.take(32 * 1024)).lines().map_while(Result::ok);
    let first = lines.next().unwrap_or_default();
    let mut range = None;
    for line in lines.take_while(|l| !l.is_empty()) {
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("range") {
                range = Some(value.trim().to_string());
            }
        }
    }
    let mut words = first.split(' ');
    let (method, path) = (words.next().unwrap_or(""), words.next().unwrap_or(""));
    let Some(path) = path.strip_prefix(prefix).filter(|p| p.starts_with('/')) else { let _ = head(&mut client, 404, &[]); return };
    // A closed connection just means that the player no longer needs the file.
    let _ = match method {
        "OPTIONS" => head(&mut client, 204, &[]),
        "GET" => answer(&mut client, path, range.as_deref()),
        _ => head(&mut client, 405, &[]),
    };
}

fn answer(client: &mut TcpStream, path: &str, range: Option<&str>) -> std::io::Result<()> {
    if let Some((folder, file)) = path.strip_prefix("/m/").and_then(|p| p.split_once('/')) {
        let folder = URL_SAFE_NO_PAD.decode(folder).ok().and_then(|b| String::from_utf8(b).ok()).unwrap_or_default();
        return pass(client, &folder, file, range);
    }
    let id = path.strip_prefix("/k/").and_then(|p| p.strip_suffix(".m3u8")).and_then(|n| n.parse::<usize>().ok());
    let text = PLAYLISTS.lock().unwrap_or_else(|e| e.into_inner()).1.iter().find(|(n, _)| Some(*n) == id).map(|(_, t)| t.clone());
    match text {
        Some(text) => whole(client, 200, "application/vnd.apple.mpegurl", text.as_bytes()),
        None => head(client, 404, &[]),
    }
}

fn pass(client: &mut TcpStream, folder: &str, file: &str, range: Option<&str>) -> std::io::Result<()> {
    if !folder.starts_with("https://") && !folder.starts_with("http://") {
        return head(client, 400, &[]);
    }
    // One agent keeps its connections open between the segments.
    static AGENT: OnceLock<ureq::Agent> = OnceLock::new();
    let agent = AGENT.get_or_init(|| ureq::Agent::config_builder().http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(15))).timeout_recv_response(Some(Duration::from_secs(30)))
        .timeout_recv_body(Some(Duration::from_secs(300))).build().into());
    let mut request = agent.get(format!("{folder}{file}")).header("User-Agent", "Mozilla/5.0 Shiori.Hub")
        .header("Accept-Encoding", "identity").header(REFERER[0].0, REFERER[0].1); // packed, its length would be wrong
    if let Some(range) = range {
        request = request.header("Range", range);
    }
    let up = match request.call() {
        Ok(up) => up,
        Err(e) => return whole(client, 502, "text/plain; charset=utf-8", e.to_string().as_bytes()),
    };
    let status = up.status().as_u16();
    let header = |name: &str| up.headers().get(name).and_then(|v| v.to_str().ok()).map(String::from);
    let kind = header("content-type").unwrap_or_else(|| "application/octet-stream".into());
    let path = file.split(['?', '#']).next().unwrap_or("").to_lowercase();
    let manifest = ["mpd", "mpegurl", "dash+xml"].iter().any(|k| kind.to_lowercase().contains(k)) || path.ends_with(".mpd") || path.ends_with(".m3u8");
    let passed: Vec<(&str, String)> = ["Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control"].into_iter()
        .filter_map(|name| header(name).map(|v| (name, v))).collect();
    let mut body = up.into_body().into_reader();
    if manifest {
        let mut bytes = vec![];
        if let Err(e) = body.read_to_end(&mut bytes) {
            return whole(client, 502, "text/plain; charset=utf-8", e.to_string().as_bytes());
        }
        let host = folder.split('/').nth(2).unwrap_or("");
        return whole(client, status, &kind, rewrite(&String::from_utf8_lossy(&bytes), host).as_bytes());
    }
    let mut headers = vec![("Content-Type", kind.as_str())];
    headers.extend(passed.iter().map(|(k, v)| (*k, v.as_str())));
    head(client, status, &headers)?;
    let mut piece = [0; 64 * 1024];
    loop {
        match body.read(&mut piece)? {
            0 => return Ok(()),
            n => client.write_all(&piece[..n])?,
        }
    }
}

/// Full addresses inside a manifest that lead to the same server also have to pass through here.
fn rewrite(text: &str, host: &str) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some(at) = ["https://", "http://"].iter().filter_map(|p| rest.find(&format!("{p}{host}"))).min() {
        let end = rest[at..].find(|c: char| c.is_whitespace() || "\"'<>".contains(c)).map_or(rest.len(), |n| at + n);
        out.push_str(&rest[..at]);
        out.push_str(&proxied(&rest[at..end]));
        rest = &rest[end..];
    }
    out + rest
}

/// Tests: follows a stream down to its first piece of video, through this server. Says what came.
#[cfg(test)]
pub fn probe(url: &str) -> String {
    let get = |url: &str| {
        let mut r = ureq::get(url).config().http_status_as_error(false).build().call().unwrap();
        (r.status().as_u16(), r.body_mut().with_config().limit(100_000_000).read_to_vec().unwrap_or_default())
    };
    let (status, body) = get(url);
    let text = String::from_utf8_lossy(&body).into_owned();
    if text.contains("<MPD") {
        let init = text.split("initialization=\"").nth(1).and_then(|t| t.split('"').next()).unwrap_or("").replace("$RepresentationID$", "0");
        let (first, body) = get(&format!("{}/{init}", url.rsplit_once('/').unwrap().0));
        return format!("mpd {status}, first file {first} {} bytes", body.len());
    }
    let lines = |t: &str| t.lines().filter(|l| !l.starts_with('#') && !l.trim().is_empty()).map(String::from).collect::<Vec<_>>();
    let variants = lines(&text);
    let Some(last) = variants.last() else { return format!("empty playlist {status}") };
    let list = lines(&String::from_utf8_lossy(&get(last).1));
    let Some(segment) = list.first() else { return "no segments".into() };
    let segment = if segment.starts_with("http") { segment.clone() } else { format!("{}/{}", last.rsplit_once('/').unwrap().0, segment.trim_start_matches("./")) };
    let segment = if segment.starts_with(base()) { segment } else { proxied(&segment) };
    let (status, body) = get(&segment);
    format!("qualities {}, segments {}, first {status} {} KB", variants.len(), list.len(), body.len() / 1024)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask(url: &str) -> TcpStream {
        let (host, path) = url.strip_prefix("http://").unwrap().split_once('/').unwrap();
        let mut s = TcpStream::connect(host).unwrap();
        write!(s, "GET /{path} HTTP/1.1\r\nHost: x\r\nrange: bytes=0-\r\n\r\n").unwrap();
        s
    }

    fn text(mut s: TcpStream) -> String {
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out
    }

    #[test]
    fn addresses() {
        let url = proxied("https://a.site/x/y/master.mpd?t=1/2");
        assert_eq!(url, format!("{}/m/{}/master.mpd?t=1/2", base(), URL_SAFE_NO_PAD.encode("https://a.site/x/y/")));
        let changed = rewrite("<A>https://a.site/x/s.m4s</A> xmlns=\"http://www.w3.org/x\"", "a.site");
        assert_eq!(changed, format!("<A>{}</A> xmlns=\"http://www.w3.org/x\"", proxied("https://a.site/x/s.m4s")));
        let made = playlist("#EXTM3U".into());
        assert!(text(ask(&made)).ends_with("\r\n\r\n#EXTM3U"));
        assert!(text(ask(&format!("{}/k/999.m3u8", base()))).starts_with("HTTP/1.1 404"));
        // Another key, as a stranger would have to guess.
        let origin = base().rsplit_once('/').unwrap().0;
        assert!(text(ask(&format!("{origin}/{:032x}/k/1.m3u8", 0))).starts_with("HTTP/1.1 404"));
        assert!(text(ask(&format!("{}/m/{}/x", base(), URL_SAFE_NO_PAD.encode("file:///C:/")))).starts_with("HTTP/1.1 400"));
    }

    #[test]
    fn a_slow_file_arrives_piece_by_piece() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = server.local_addr().unwrap();
        let (go, wait) = std::sync::mpsc::channel::<()>();
        std::thread::spawn(move || {
            let (mut s, _) = server.accept().unwrap();
            let asked: Vec<String> = BufReader::new(s.try_clone().unwrap()).lines().map_while(Result::ok).take_while(|l| !l.is_empty()).collect();
            assert!(asked.iter().any(|l| l.eq_ignore_ascii_case("range: bytes=0-")));
            s.write_all(b"HTTP/1.1 206 OK\r\nContent-Length: 10\r\nContent-Range: bytes 0-9/10\r\n\r\nfirst").unwrap();
            wait.recv().unwrap(); // the rest leaves only after the first half has got through
            s.write_all(b"after").unwrap();
        });
        let mut s = ask(&proxied(&format!("http://{address}/v/seg.ts")));
        let mut got = String::new();
        let mut piece = [0; 1024];
        while !got.ends_with("first") {
            let n = s.read(&mut piece).unwrap();
            assert!(n > 0, "{got}");
            got += std::str::from_utf8(&piece[..n]).unwrap();
        }
        go.send(()).unwrap();
        assert!(got.starts_with("HTTP/1.1 206") && got.contains("Content-Range: bytes 0-9/10") && got.contains("Content-Length: 10"), "{got}");
        assert_eq!(text(s), "after");
    }
}
