//! What only the Windows version has: the tray, the widget on the desktop, global shortcuts,
//! picture-in-picture that lets clicks through.
use serde_json::Value;
use std::fs;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Emitter, Manager, PhysicalPosition, State, Window, WindowEvent, Wry,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::{err, shots_dir, Db};

pub struct TrayItems(Vec<MenuItem<Wry>>);

/// The interface owns the translations, so it sends the tray menu its labels.
#[tauri::command]
pub fn set_tray_labels(items: State<TrayItems>, labels: Vec<String>) {
    for (item, label) in items.0.iter().zip(labels) {
        let _ = item.set_text(label);
    }
}

#[tauri::command]
pub fn open_shots(app: AppHandle, title: String) -> Result<(), String> {
    let dir = shots_dir(&app, &title)?;
    fs::create_dir_all(&dir).map_err(err)?;
    std::process::Command::new("explorer.exe").arg(dir).spawn().map_err(err)?;
    Ok(())
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Called by the widget: bring the hub up and tell it what to do.
#[tauri::command]
pub fn show_main(app: AppHandle, action: String) {
    show_main_window(&app);
    let _ = app.emit_to("main", "action", action);
}

#[tauri::command]
pub fn set_click_through(app: AppHandle, on: bool) -> Result<(), String> {
    let w = app.get_webview_window("main").ok_or("немає вікна")?;
    w.set_ignore_cursor_events(on).map_err(err)?;
    let _ = app.emit_to("main", "click-through", on);
    Ok(())
}

#[tauri::command]
pub fn set_widget(app: AppHandle, visible: bool) {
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
pub fn widget_layout(app: AppHandle, width: f64, height: f64, corner: String, at: Option<(i32, i32)>) -> Result<(), String> {
    let w = app.get_webview_window("widget").ok_or("немає вікна")?;
    w.set_size(tauri::LogicalSize::new(width, height)).map_err(err)?;
    place_widget(&app, &corner, at);
    Ok(())
}

/// Global shortcuts chosen by the user. Returns the ones another program already owns.
#[tauri::command]
pub fn set_hotkeys(app: AppHandle, keys: Vec<(String, String)>) -> Result<Vec<String>, String> {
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

pub fn plugins(builder: tauri::Builder<Wry>) -> tauri::Builder<Wry> {
    builder
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_main_window(app)))
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .on_window_event(window_event)
}

fn window_event(window: &Window, event: &WindowEvent) {
    // Closing a window only hides it; the app lives in the tray.
    if let WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        let _ = window.hide();
        let _ = window.app_handle().emit_to("main", "hidden", window.label());
    }
}

pub fn tray(app: &App) -> Result<(), Box<dyn std::error::Error>> {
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
    Ok(())
}

pub fn widget(handle: &AppHandle) -> tauri::Result<()> {
    if let Some(widget) = handle.get_webview_window("widget") {
        pin_to_desktop(&widget);
        place_widget(handle, "br", None);
        // Shown from here: a request from the interface could arrive before this window existed.
        if setting(handle, "widget") != Some(Value::Bool(false)) {
            widget.show()?;
        }
    }
    Ok(())
}
