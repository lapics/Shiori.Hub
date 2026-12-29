//! Online video source: Shiori.Hub ↔ bundled Python sidecar (Kodik and
//! AniBoom via AnimeParsers). The child lives in the app's resource folder; it is spawned
//! lazily the first time the UI asks for anything online, and killed on exit.

use serde::Deserialize;
use serde_json::Value;
use std::{
    io::{BufRead, BufReader},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{Mutex, OnceLock},
    time::Duration,
};
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

struct Running {
    port: u16,
    child: Child,
    /// Kept so the child does not see EOF and shut down while we are alive.
    _stdin: ChildStdin,
}

/// One shared child per app process.
static SIDECAR: OnceLock<Mutex<Option<Running>>> = OnceLock::new();

fn ensure_started(app: &AppHandle) -> Result<u16, String> {
    let slot = SIDECAR.get_or_init(|| Mutex::new(None));
    let mut guard = slot.lock().map_err(|e| e.to_string())?;

    // Reuse if the child is still alive; otherwise clear and respawn.
    if let Some(run) = guard.as_mut() {
        if matches!(run.child.try_wait(), Ok(None)) {
            return Ok(run.port);
        }
        *guard = None;
    }

    let dir = app
        .path()
        .resource_dir()
        .map_err(|e| e.to_string())?
        .join("resources")
        .join("sidecar");
    let py = dir.join("python.exe");
    let script = dir.join("sidecar.py");
    if !py.exists() || !script.exists() {
        return Err("sidecar is missing from the installation".into());
    }

    let mut cmd = Command::new(&py);
    cmd.arg("-B")
        .arg(&script)
        .current_dir(&dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd.spawn().map_err(|e| format!("не вдалося запустити sidecar: {e}"))?;
    let stdin = child.stdin.take().ok_or("stdin not piped")?;
    let stdout = child.stdout.take().ok_or("stdout not piped")?;

    // Read the first line: expect "PORT=<n>".
    let mut reader = BufReader::new(stdout);
    let mut line = String::new();
    reader.read_line(&mut line).map_err(|e| e.to_string())?;
    let port: u16 = line
        .trim()
        .strip_prefix("PORT=")
        .ok_or_else(|| format!("unexpected sidecar handshake: {line:?}"))?
        .parse()
        .map_err(|e: std::num::ParseIntError| e.to_string())?;

    // Drain the rest in the background so the pipe never blocks the child.
    std::thread::spawn(move || {
        let mut sink = reader;
        let mut buf = String::new();
        while sink.read_line(&mut buf).unwrap_or(0) > 0 {
            buf.clear();
        }
    });

    *guard = Some(Running { port, child, _stdin: stdin });
    Ok(port)
}

#[derive(Deserialize)]
struct Reply {
    ok: bool,
    #[serde(default)]
    data: Value,
    #[serde(default)]
    error: String,
}

fn call(app: &AppHandle, endpoint: &str, body: Value) -> Result<Value, String> {
    let port = ensure_started(app)?;
    let url = format!("http://127.0.0.1:{port}/{endpoint}");
    let reply: Reply = ureq::post(&url)
        .config()
        .timeout_global(Some(Duration::from_secs(60)))
        .build()
        .send_json(body)
        .map_err(|e| format!("sidecar: {e}"))?
        .body_mut()
        .with_config()
        .limit(80 * 1024 * 1024) // a clip is far above ureq's 10 MB default
        .read_json()
        .map_err(|e| format!("sidecar: {e}"))?;
    if reply.ok { Ok(reply.data) } else { Err(reply.error) }
}

#[tauri::command]
pub async fn online_sources(app: AppHandle, mal_id: u64) -> Result<Value, String> {
    call(&app, "sources", serde_json::json!({ "mal_id": mal_id }))
}

/// Views of each dub, to show which one people prefer.
#[tauri::command]
pub async fn online_popularity(app: AppHandle, mal_id: u64) -> Result<Value, String> {
    call(&app, "popularity", serde_json::json!({ "mal_id": mal_id }))
}

#[tauri::command]
pub async fn online_resolve(
    app: AppHandle,
    mal_id: u64,
    translation_id: String,
    episode: u32,
) -> Result<Value, String> {
    call(
        &app,
        "resolve",
        serde_json::json!({
            "mal_id": mal_id,
            "translation_id": translation_id,
            "episode": episode,
        }),
    )
}
#[tauri::command]
pub async fn online_clip(app: AppHandle, url: String) -> Result<Value, String> {
    call(&app, "clip", serde_json::json!({ "url": url }))
}

/// Called at exit. The watcher in the sidecar quits on EOF too; this is a belt
/// and braces for when the process does not drop cleanly.
pub fn shutdown() {
    if let Some(slot) = SIDECAR.get() {
        if let Ok(mut guard) = slot.lock() {
            if let Some(mut run) = guard.take() {
                let _ = run.child.kill();
                let _ = run.child.wait();
            }
        }
    }
}
