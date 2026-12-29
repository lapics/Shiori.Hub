#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod discord;
mod filler;
mod links;
mod names;
mod online;
mod update;

use base64::Engine;
use rusqlite::{types::Value as Sql, types::ValueRef, Connection};
use serde_json::{json, Map, Value};
use std::{fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, State, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

struct Db(Mutex<Connection>);
struct TrayItems(Vec<MenuItem<tauri::Wry>>);

/// The interface owns the translations, so it sends the tray menu its labels.
#[tauri::command]
fn set_tray_labels(items: State<TrayItems>, labels: Vec<String>) {
    for (item, label) in items.0.iter().zip(labels) {
        let _ = item.set_text(label);
    }
}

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

#[tauri::command]
fn open_shots(app: AppHandle, title: String) -> Result<(), String> {
    let dir = shots_dir(&app, &title)?;
    fs::create_dir_all(&dir).map_err(err)?;
    std::process::Command::new("explorer.exe").arg(dir).spawn().map_err(err)?;
    Ok(())
}

fn show_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Called by the widget: bring the hub up and tell it what to do.
#[tauri::command]
fn show_main(app: AppHandle, action: String) {
    show_main_window(&app);
    let _ = app.emit_to("main", "action", action);
}

#[tauri::command]
fn set_click_through(app: AppHandle, on: bool) -> Result<(), String> {
    let w = app.get_webview_window("main").ok_or("немає вікна")?;
    w.set_ignore_cursor_events(on).map_err(err)?;
    let _ = app.emit_to("main", "click-through", on);
    Ok(())
}

#[tauri::command]
fn set_widget(app: AppHandle, visible: bool) {
    if let Some(w) = app.get_webview_window("widget") {
        let _ = if visible { w.show() } else { w.hide() };
    }
}

/// corner: "tl" | "tr" | "bl" | "br" | "free" (then `at` is the remembered position).
fn place_widget(app: &AppHandle, corner: &str, at: Option<(i32, i32)>) {
    let Some(w) = app.get_webview_window("widget") else { return };
    if corner == "free" {
        if let Some((x, y)) = at {
            let _ = w.set_position(PhysicalPosition::new(x, y));
        }
        return;
    }
    let (Ok(Some(mon)), Ok(size)) = (w.primary_monitor(), w.outer_size()) else { return };
    let area = mon.work_area();
    let margin = (16.0 * mon.scale_factor()) as i32;
    let x = if corner.ends_with('l') { area.position.x + margin } else { area.position.x + area.size.width as i32 - size.width as i32 - margin };
    let y = if corner.starts_with('t') { area.position.y + margin } else { area.position.y + area.size.height as i32 - size.height as i32 - margin };
    let _ = w.set_position(PhysicalPosition::new(x, y));
}

#[tauri::command]
fn widget_layout(app: AppHandle, width: f64, height: f64, corner: String, at: Option<(i32, i32)>) -> Result<(), String> {
    let w = app.get_webview_window("widget").ok_or("немає вікна")?;
    w.set_size(tauri::LogicalSize::new(width, height)).map_err(err)?;
    place_widget(&app, &corner, at);
    Ok(())
}

/// Global shortcuts chosen by the user. Returns the ones another program already owns.
#[tauri::command]
fn set_hotkeys(app: AppHandle, keys: Vec<(String, String)>) -> Result<Vec<String>, String> {
    let shortcuts = app.global_shortcut();
    shortcuts.unregister_all().map_err(err)?;
    let mut failed = Vec::new();
    for (combo, action) in keys {
        let result = shortcuts.on_shortcut(combo.as_str(), move |app, _, event| {
            if event.state == ShortcutState::Pressed {
                let _ = app.emit_to("main", "hotkey", action.clone());
            }
        });
        if result.is_err() {
            failed.push(combo);
        }
    }
    Ok(failed)
}

fn setting(app: &AppHandle, key: &str) -> Option<Value> {
    let state = app.state::<Db>();
    let conn = state.0.lock().ok()?;
    let text: String = conn.query_row("SELECT value FROM settings WHERE key = ?", [key], |row| row.get(0)).ok()?;
    serde_json::from_str(&text).ok()
}

/// Makes the desktop itself the owner of the widget, so "Show desktop" (Win+D) does not hide it.
fn pin_to_desktop(window: &tauri::WebviewWindow) {
    #[link(name = "user32")]
    extern "system" {
        fn FindWindowW(class: *const u16, title: *const u16) -> isize;
        fn SetWindowLongPtrW(window: isize, index: i32, value: isize) -> isize;
    }
    const GWLP_HWNDPARENT: i32 = -8;
    let class: Vec<u16> = "Progman\0".encode_utf16().collect();
    let Ok(hwnd) = window.hwnd() else { return };
    unsafe {
        let desktop = FindWindowW(class.as_ptr(), std::ptr::null());
        if desktop != 0 {
            SetWindowLongPtrW(hwnd.0 as isize, GWLP_HWNDPARENT, desktop);
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_main_window(app)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            db, scan_folder, allow_media, read_subtitle, save_shot, list_shots, open_shots,
            show_main, set_click_through, set_widget, widget_layout, set_hotkeys, links::link_preview, names::anime_names, names::search_names, names::anime_description, set_tray_labels,
            online::online_sources, online::online_resolve, online::online_clip, online::online_popularity,
            update::check_update, update::install_update, discord::discord_presence, filler::filler_page
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let dir = match std::env::var_os("ANIMEHUB_DATA") {
                Some(d) => PathBuf::from(d),
                None => app.path().app_data_dir()?,
            };
            fs::create_dir_all(&dir)?;
            let conn = Connection::open(dir.join("animehub.db"))?;
            conn.execute_batch(SCHEMA)?;
            // One-off migration for DBs created before the online source landed.
            let _ = conn.execute("ALTER TABLE titles ADD COLUMN online TEXT", []);
            app.manage(Db(Mutex::new(conn)));

            let open = MenuItem::with_id(app, "open", "Відкрити хаб", true, None::<&str>)?;
            let widget = MenuItem::with_id(app, "widget", "Показати / сховати віджет", true, None::<&str>)?;
            let unlock = MenuItem::with_id(app, "unlock", "Вимкнути «клік-крізь»", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Вийти", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &widget, &unlock, &quit])?;
            app.manage(TrayItems(vec![open.clone(), widget.clone(), unlock.clone(), quit.clone()]));
            TrayIconBuilder::new()
                .icon(app.default_window_icon().cloned().ok_or("немає іконки")?)
                .tooltip("Shiori.Hub")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main_window(app),
                    "widget" => {
                        if let Some(w) = app.get_webview_window("widget") {
                            let visible = w.is_visible().unwrap_or(false);
                            set_widget(app.clone(), !visible);
                        }
                    }
                    "unlock" => {
                        let _ = set_click_through(app.clone(), false);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        show_main_window(tray.app_handle());
                    }
                })
                .build(app)?;

            // Windows are created last, so the interface never runs before everything it calls exists.
            for config in app.config().app.windows.clone() {
                tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?.build()?;
            }
            if let Some(widget) = handle.get_webview_window("widget") {
                pin_to_desktop(&widget);
                place_widget(&handle, "br", None);
                // Shown from here: a request from the interface could arrive before this window existed.
                if setting(&handle, "widget") != Some(Value::Bool(false)) {
                    widget.show()?;
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing a window only hides it; the app lives in the tray.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
                let _ = window.app_handle().emit_to("main", "hidden", window.label());
            }
        })
        .build(tauri::generate_context!())
        .expect("не вдалося запустити Shiori.Hub")
        .run(|_app, event| {
            if let tauri::RunEvent::Exit = event {
                online::shutdown();
            }
        });
}
