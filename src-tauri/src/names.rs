//! Russian titles (Shikimori) and Ukrainian titles (Hikka), looked up by MyAnimeList id.
use serde_json::{json, Map, Value};
use std::time::Duration;

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(12))).build().into()
}

fn get(url: &str) -> Option<Value> {
    let mut response = agent().get(url).header("User-Agent", "ShioriHub/0.1").call().ok()?;
    serde_json::from_str(&response.body_mut().read_to_string().ok()?).ok()
}

fn post(url: &str, body: Value) -> Option<Value> {
    let mut response = agent()
        .post(url)
        .header("User-Agent", "ShioriHub/0.1")
        .header("Content-Type", "application/json")
        .send(body.to_string())
        .ok()?;
    serde_json::from_str(&response.body_mut().read_to_string().ok()?).ok()
}

/// lang: "ru" | "uk". Returns { "<mal id>": "title" }; titles the source does not know are absent.
/// An error means the source could not be reached, so nothing should be remembered.
#[tauri::command(async)]
pub fn anime_names(ids: Vec<i64>, lang: String) -> Result<Value, String> {
    let mut out = Map::new();
    for chunk in ids.chunks(50) {
        let (list, id_key, name_key) = if lang == "ru" {
            let joined = chunk.iter().map(i64::to_string).collect::<Vec<_>>().join(",");
            (get(&format!("https://shikimori.io/api/animes?limit=50&ids={joined}")), "id", "russian")
        } else {
            (post("https://api.hikka.io/integrations/mal/anime", json!({ "mal_ids": chunk })), "mal_id", "title_ua")
        };
        let list = list.ok_or("джерело назв недоступне")?;
        for item in list.as_array().ok_or("джерело назв недоступне")? {
            if let (Some(id), Some(name)) = (item[id_key].as_i64(), item[name_key].as_str()) {
                if !name.is_empty() {
                    out.insert(id.to_string(), json!(name));
                }
            }
        }
    }
    Ok(Value::Object(out))
}

/// MyAnimeList ids matching a Cyrillic query, best first.
#[tauri::command(async)]
pub fn search_names(text: String, lang: String) -> Vec<i64> {
    let ukrainian = || {
        post("https://api.hikka.io/anime?size=20", json!({ "query": text }))
            .and_then(|v| v["list"].as_array().map(|l| l.iter().filter_map(|a| a["mal_id"].as_i64()).collect::<Vec<_>>()))
            .unwrap_or_default()
    };
    let russian = || {
        let query: String = text.bytes().map(|b| format!("%{b:02X}")).collect();
        get(&format!("https://shikimori.io/api/animes?limit=20&search={query}"))
            .and_then(|v| v.as_array().map(|l| l.iter().filter_map(|a| a["id"].as_i64()).collect::<Vec<_>>()))
            .unwrap_or_default()
    };
    // Ask the source of the chosen language first, the other one if it finds nothing.
    let first = if lang == "ru" { russian() } else { ukrainian() };
    if !first.is_empty() {
        return first;
    }
    if lang == "ru" { ukrainian() } else { russian() }
}

/// Description in "ru" (Shikimori) or "uk" (Hikka), with the markup of the source; empty if it has none.
#[tauri::command(async)]
pub fn anime_description(mal_id: i64, lang: String) -> Result<String, String> {
    let found = if lang == "ru" {
        get(&format!("https://shikimori.io/api/animes/{mal_id}")).map(|v| v["description"].clone())
    } else {
        post("https://api.hikka.io/integrations/mal/anime", json!({ "mal_ids": [mal_id] })).map(|v| v[0]["synopsis_ua"].clone())
    };
    Ok(found.ok_or("джерело описів недоступне")?.as_str().unwrap_or("").to_string())
}
