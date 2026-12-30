#[cfg(desktop)]
mod clip;
#[cfg(desktop)]
mod desktop;
#[cfg(desktop)]
mod discord;
mod filler;
mod google;
mod links;
mod media;
mod names;
mod online;
mod source;
mod sync;
mod update;

use base64::Engine;
use rusqlite::{types::Value as Sql, types::ValueRef, Connection};
use serde_json::{json, Map, Value};
use std::{fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Manager, State};

struct Db(Mutex<Connection>);

const VIDEO: [&str; 6] = ["mp4", "mkv", "webm", "m4v", "mov", "ogv"];
const SUBS: [&str; 3] = ["srt", "ass", "vtt"];

const SCHEMA: &str = "
PRAGMA journal_mode=WAL;
PRAGMA synchronous=FULL;
CREATE TABLE IF NOT EXISTS titles(
  id INTEGER PRIMARY KEY, anilist_id INTEGER UNIQUE, mal_id INTEGER, name TEXT NOT NULL,
  cover TEXT, banner TEXT, description TEXT, genres TEXT DEFAULT '[]', rating INTEGER,
  total INTEGER, minutes INTEGER, year INTEGER, list TEXT DEFAULT 'planned',
  my_score INTEGER, notes TEXT DEFAULT '', favorite INTEGER DEFAULT 0, added_at INTEGER,
  online TEXT);
CREATE TABLE IF NOT EXISTS episodes(
  title_id INTEGER, num INTEGER, src TEXT, subs TEXT DEFAULT '[]', position REAL DEFAULT 0,
  duration REAL DEFAULT 0, watched INTEGER DEFAULT 0, last_at INTEGER, PRIMARY KEY(title_id, num));
CREATE TABLE IF NOT EXISTS sessions(
  id INTEGER PRIMARY KEY, title_id INTEGER, num INTEGER, day TEXT, started_at INTEGER, seconds REAL);
CREATE TABLE IF NOT EXISTS completions(
  id INTEGER PRIMARY KEY, title_id INTEGER, num INTEGER, day TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS extra(key TEXT PRIMARY KEY, value TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS names(mal_id INTEGER, lang TEXT, name TEXT, at INTEGER, PRIMARY KEY(mal_id, lang));
";

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

#[tauri::command]
fn db(state: State<Db>, sql: String, params: Vec<Value>) -> Result<Vec<Map<String, Value>>, String> {
    let conn = state.0.lock().map_err(err)?;
    let mut stmt = conn.prepare(&sql).map_err(err)?;
    let names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let bound = params.into_iter().map(|v| match v {
        Value::Null => Sql::Null,
        Value::Bool(b) => Sql::Integer(b as i64),
        Value::Number(n) => n.as_i64().map(Sql::Integer).unwrap_or_else(|| Sql::Real(n.as_f64().unwrap_or(0.0))),
        Value::String(s) => Sql::Text(s),
        other => Sql::Text(other.to_string()),
    });
    let mut rows = stmt.query(rusqlite::params_from_iter(bound)).map_err(err)?;
    let mut out = Vec::new();
    while let Some(row) = rows.next().map_err(err)? {
        let mut obj = Map::new();
        for (i, name) in names.iter().enumerate() {
            let v = match row.get_ref(i).map_err(err)? {
                ValueRef::Integer(n) => json!(n),
                ValueRef::Real(f) => json!(f),
                ValueRef::Text(t) => json!(String::from_utf8_lossy(t)),
                _ => Value::Null,
            };
            obj.insert(name.clone(), v);
        }
        out.push(obj);
    }
    Ok(out)
}

fn ext_of(p: &Path) -> String {
    p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase()
}

fn walk(dir: &Path, depth: u8, videos: &mut Vec<String>, subs: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if depth > 0 {
                walk(&path, depth - 1, videos, subs);
            }
        } else if VIDEO.contains(&ext_of(&path).as_str()) {
            videos.push(path.to_string_lossy().into_owned());
        } else if SUBS.contains(&ext_of(&path).as_str()) {
            subs.push(path.to_string_lossy().into_owned());
        }
    }
}

#[tauri::command]
fn scan_folder(path: String) -> Value {
    let (mut videos, mut subs) = (Vec::new(), Vec::new());
    walk(Path::new(&path), 2, &mut videos, &mut subs);
    json!({ "videos": videos, "subs": subs })
}

/// Lets the webview read the folder that holds a video file.
#[tauri::command]
fn allow_media(app: AppHandle, path: String) -> Result<(), String> {
    let dir = Path::new(&path).parent().ok_or("немає теки")?;
    app.asset_protocol_scope().allow_directory(dir, false).map_err(err)
}

#[tauri::command]
fn read_subtitle(path: String) -> Result<String, String> {
    if !SUBS.contains(&ext_of(Path::new(&path)).as_str()) {
        return Err("не файл субтитрів".into());
    }
    let bytes = fs::read(path).map_err(err)?;
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return Ok(encoding_rs::UTF_16LE.decode(&bytes).0.into_owned());
    }
    Ok(match std::str::from_utf8(&bytes) {
        Ok(s) => s.trim_start_matches('\u{feff}').to_string(),
        Err(_) => encoding_rs::WINDOWS_1251.decode(&bytes).0.into_owned(),
    })
}

fn safe_name(s: &str) -> String {
    let cleaned: String = s.chars().map(|c| if "<>:\"/\\|?*".contains(c) || c.is_control() { '_' } else { c }).collect();
    let cleaned = cleaned.trim().trim_end_matches('.').chars().take(80).collect::<String>();
    if cleaned.is_empty() { "Без назви".into() } else { cleaned }
}

fn shots_dir(app: &AppHandle, title: &str) -> Result<PathBuf, String> {
    Ok(app.path().picture_dir().map_err(err)?.join("Shiori.Hub").join(safe_name(title)))
}

#[tauri::command]
fn save_shot(app: AppHandle, title: String, name: String, data: String) -> Result<String, String> {
    let dir = shots_dir(&app, &title)?;
    fs::create_dir_all(&dir).map_err(err)?;
    let file = dir.join(format!("{}.png", safe_name(&name)));
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(err)?;
    fs::write(&file, bytes).map_err(err)?;
    Ok(file.to_string_lossy().into_owned())
}

#[tauri::command]
fn list_shots(app: AppHandle, title: String) -> Result<Vec<String>, String> {
    let dir = shots_dir(&app, &title)?;
    let Ok(entries) = fs::read_dir(&dir) else { return Ok(vec![]) };
    app.asset_protocol_scope().allow_directory(&dir, false).map_err(err)?;
    let mut out: Vec<String> = entries
        .flatten()
        .filter(|e| ext_of(&e.path()) == "png")
        .map(|e| e.path().to_string_lossy().into_owned())
        .collect();
    out.sort();
    out.reverse();
    Ok(out)
}

/// Opens a page in the browser of the system.
fn open_url(app: &AppHandle, url: &str) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let _ = app;
        std::process::Command::new("rundll32.exe").args(["url.dll,FileProtocolHandler", url]).spawn().map_err(err)?;
        Ok(())
    }
    #[cfg(mobile)]
    {
        use tauri_plugin_opener::OpenerExt;
        app.opener().open_url(url, None::<&str>).map_err(err)
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());
    #[cfg(desktop)]
    let builder = desktop::plugins(builder);
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_opener::init());
    builder
        .invoke_handler(tauri::generate_handler![
            db, scan_folder, allow_media, read_subtitle, save_shot, list_shots,
            links::link_preview, names::anime_names, names::search_names, names::anime_description,
            online::online_sources, online::online_resolve, online::online_popularity, filler::filler_page,
            sync::sync_start, sync::sync_apply, sync::sync_pending, sync::sync_sent,
            google::google_login, google::google_cancel, update::check_update, update::install_update,
            #[cfg(desktop)] desktop::set_tray_labels,
            #[cfg(desktop)] desktop::open_shots,
            #[cfg(desktop)] desktop::show_main,
            #[cfg(desktop)] desktop::set_click_through,
            #[cfg(desktop)] desktop::set_widget,
            #[cfg(desktop)] desktop::widget_layout,
            #[cfg(desktop)] desktop::set_hotkeys,
            #[cfg(desktop)] clip::online_clip,
            #[cfg(desktop)] discord::discord_presence
        ])
        .setup(|app| {
            let dir = match std::env::var_os("ANIMEHUB_DATA") {
                Some(d) => PathBuf::from(d),
                None => app.path().app_data_dir()?,
            };
            fs::create_dir_all(&dir)?;
            let conn = Connection::open(dir.join("animehub.db"))?;
            conn.execute_batch(SCHEMA)?;
            // One-off migration for DBs created before the online source landed.
            let _ = conn.execute("ALTER TABLE titles ADD COLUMN online TEXT", []);
            conn.execute_batch(sync::SCHEMA)?;
            app.manage(Db(Mutex::new(conn)));

            #[cfg(desktop)]
            desktop::tray(app)?;
            // Windows are created last, so the interface never runs before everything it calls exists.
            for config in app.config().app.windows.clone() {
                tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?.build()?;
            }
            #[cfg(desktop)]
            desktop::widget(app.handle())?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("не вдалося запустити Shiori.Hub")
        .run(|_app, event| {
            if let tauri::RunEvent::Exit = event {
                #[cfg(desktop)]
                clip::shutdown();
            }
        });
}
