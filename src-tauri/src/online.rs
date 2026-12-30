//! Commands of source.rs.
use serde_json::Value;

use crate::source;

/// The sites answer slowly; the wait must not hold up the other commands.
async fn aside(work: impl FnOnce() -> Result<Value, String> + Send + 'static) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn online_sources(mal_id: u64) -> Result<Value, String> {
    aside(move || source::sources(mal_id)).await
}

/// Views of each dub, to show which one people prefer.
#[tauri::command]
pub async fn online_popularity(mal_id: u64) -> Result<Value, String> {
    aside(move || source::popularity(mal_id)).await
}

#[tauri::command]
pub async fn online_resolve(mal_id: u64, translation_id: String, episode: u32) -> Result<Value, String> {
    aside(move || source::resolve(mal_id, &translation_id, episode)).await
}
