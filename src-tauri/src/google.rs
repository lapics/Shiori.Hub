//! "Sign in with Google": the system browser shows Google's own page and returns the answer to a
//! listener on this computer. Google refuses to work inside embedded web views.
use std::{
    io::{ErrorKind, Read, Write},
    net::{TcpListener, TcpStream},
    sync::atomic::{AtomicUsize, Ordering::SeqCst},
    time::{Duration, Instant},
};
use tauri::AppHandle;

/// Registered in the Google Cloud console as an authorised redirect address, so it cannot vary.
const ADDRESS: &str = "127.0.0.1:47831";
const WAIT: Duration = Duration::from_secs(300);

/// Only the newest attempt goes on; the number of an abandoned one no longer matches.
static ATTEMPT: AtomicUsize = AtomicUsize::new(0);

/// The answer is in the part of the address after '#', which only a script on the page can read.
const PAGE: &str = r#"<!doctype html><meta charset="utf-8"><title>Shiori.Hub</title>
<style>body{margin:0;height:100vh;display:grid;place-content:center;background:#0b0d1c;color:#e8e6f0;font:18px system-ui;text-align:center}b{color:#ec7063;letter-spacing:.2em;font-size:13px}</style>
<body><b>SHIORI.HUB</b><p id="t"></p><script>
const answer = location.hash.slice(1), text = TEXTS;
history.replaceState(null, '', '/');
fetch('/done', { method: 'POST', body: answer }).then((r) => r.ok, () => false).then((ok) => { document.getElementById('t').textContent = text[ok ? 0 : 1]; });
</script>"#;

fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'\r\nConnection: close\r\n\r\n{body}", body.len());
}

/// Reads one request: its first line and its body. Anything slow, foreign or oversized is dropped.
fn receive(stream: &mut TcpStream) -> Option<(String, String)> {
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(3))).ok()?;
    let mut data = Vec::new();
    let mut part = [0u8; 4096];
    loop {
        let text = String::from_utf8_lossy(&data).into_owned();
        if let Some((head, body)) = text.split_once("\r\n\r\n") {
            let header = |name: &str| head.lines().skip(1).filter_map(|l| l.split_once(':')).find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.trim());
            if header("host") != Some(ADDRESS) {
                return None;
            }
            if body.len() >= header("content-length").and_then(|n| n.parse().ok()).unwrap_or(0) {
                return Some((head.lines().next()?.to_string(), body.to_string()));
            }
        }
        let n = stream.read(&mut part).ok()?;
        if n == 0 || data.len() > 16_000 {
            return None;
        }
        data.extend_from_slice(&part[..n]);
    }
}

fn wait(listener: TcpListener, state: &str, page: &str, attempt: usize) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let end = Instant::now() + WAIT;
    while ATTEMPT.load(SeqCst) == attempt {
        if Instant::now() > end {
            return Err("час на вхід минув, спробуйте ще раз".into());
        }
        let mut stream = match listener.accept() {
            Ok((stream, _)) => stream,
            Err(e) if e.kind() == ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(100));
                continue;
            }
            Err(e) => return Err(e.to_string()),
        };
        let Some((line, body)) = receive(&mut stream) else { continue };
        if line.starts_with("GET / ") || line.starts_with("GET /?") {
            respond(&mut stream, "200 OK", page);
        } else if line.starts_with("POST /done ") {
            let field = |name: &str| body.split('&').filter_map(|p| p.split_once('=')).find(|(k, _)| *k == name).map(|(_, v)| v);
            // Without our own random state the answer is not to our question.
            if field("state") != Some(state) {
                respond(&mut stream, "400 Bad Request", "");
                continue;
            }
            return match field("id_token") {
                Some(token) => {
                    respond(&mut stream, "200 OK", "");
                    Ok(token.to_string())
                }
                None => {
                    respond(&mut stream, "400 Bad Request", "");
                    Err("вхід через Google скасовано".into())
                }
            };
        } else {
            respond(&mut stream, "404 Not Found", "");
        }
    }
    Err("вхід через Google скасовано".into())
}

/// The previous attempt needs a moment to let the address go.
fn bind() -> Result<TcpListener, String> {
    for _ in 0..20 {
        if let Ok(listener) = TcpListener::bind(ADDRESS) {
            return Ok(listener);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("порт для входу зайнятий іншою програмою".into())
}

/// Returns Google's ID token. `texts` are what the browser page says on success and on failure.
#[tauri::command]
pub async fn google_login(app: AppHandle, client_id: String, state: String, nonce: String, texts: (String, String)) -> Result<String, String> {
    let plain = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-._".contains(c));
    if ![&client_id, &state, &nonce].iter().all(|s| plain(s)) {
        return Err("неправильні налаштування входу".into());
    }
    let attempt = ATTEMPT.fetch_add(1, SeqCst) + 1;
    let page = PAGE.replace("TEXTS", &serde_json::to_string(&texts).map_err(|e| e.to_string())?.replace('<', "\\u003c"));
    let browser = app.clone();
    let answer = tauri::async_runtime::spawn_blocking(move || {
        let listener = bind()?;
        let url = format!("https://accounts.google.com/o/oauth2/v2/auth?client_id={client_id}&redirect_uri=http%3A%2F%2F127.0.0.1%3A47831&response_type=id_token&scope=openid%20email&state={state}&nonce={nonce}&prompt=select_account");
        // Tests answer in place of the browser.
        if std::env::var_os("ANIMEHUB_NO_BROWSER").is_none() {
            crate::open_url(&browser, &url)?;
        }
        wait(listener, &state, &page, attempt)
    }).await.map_err(|e| e.to_string())?;
    #[cfg(desktop)]
    if answer.is_ok() {
        crate::desktop::show_main_window(&app);
    }
    #[cfg(mobile)]
    drop(app);
    answer
}

#[tauri::command]
pub fn google_cancel() {
    ATTEMPT.fetch_add(1, SeqCst);
}
