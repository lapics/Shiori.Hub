//! Caption and preview frames of a short video (TikTok, YouTube Shorts, Instagram Reels).
use base64::Engine;
use serde_json::{json, Value};
use std::time::Duration;

const AGENT: &str = "Mozilla/5.0 (compatible; AnimeHub/0.1)";

fn get(url: &str) -> Result<Vec<u8>, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(20)))
        .build()
        .into();
    let mut response = agent.get(url).header("User-Agent", AGENT).call().map_err(|e| e.to_string())?;
    response.body_mut().read_to_vec().map_err(|e| e.to_string())
}

fn host(url: &str) -> &str {
    let rest = url.strip_prefix("https://").unwrap_or("");
    rest.split(['/', '?', '#']).next().unwrap_or("")
}

fn is_site(url: &str, site: &str) -> bool {
    let h = host(url);
    h == site || h.ends_with(&format!(".{site}"))
}

fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

fn youtube_id(url: &str) -> Option<String> {
    let id = ["/shorts/", "youtu.be/", "v="].iter().find_map(|mark| url.split_once(mark).map(|(_, rest)| rest))?;
    let id: String = id.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect();
    (id.len() == 11).then_some(id)
}

/// Value of an og: meta tag, if the page exposes it to visitors who are not signed in.
fn meta(html: &str, property: &str) -> Option<String> {
    let (_, rest) = html.split_once(&format!("property=\"{property}\""))?;
    let (_, rest) = rest.split_once("content=\"")?;
    let (value, _) = rest.split_once('"')?;
    Some(value.replace("&amp;", "&").replace("&quot;", "\""))
}

fn preloaded_image(html: &str) -> Option<String> {
    html.split("<link ").find_map(|tag| {
        let tag = tag.split_once('>')?.0;
        if !tag.contains("as=\"image\"") {
            return None;
        }
        let url = tag.split_once("href=\"")?.1.split_once('"')?.0.replace("&amp;", "&");
        host(&url).contains(".tiktokcdn").then_some(url)
    })
}

#[tauri::command(async)]
pub fn link_preview(url: String) -> Result<Value, String> {
    let url = url.trim();
    let (caption, images) = if is_site(url, "tiktok.com") {
        let data: Value = get(&format!("https://www.tiktok.com/oembed?url={}", encode(url)))
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        let mut image = data["thumbnail_url"].as_str().map(str::to_string);
        if image.is_none() {
            // oEmbed often omits the cover, but the video page preloads it.
            image = preloaded_image(&String::from_utf8_lossy(&get(url)?));
        }
        (data["title"].as_str().unwrap_or("").to_string(), image.into_iter().collect::<Vec<_>>())
    } else if is_site(url, "youtube.com") || is_site(url, "youtu.be") {
        let id = youtube_id(url).ok_or("Не бачу ідентифікатора відео в посиланні")?;
        let data: Value = get(&format!("https://www.youtube.com/oembed?format=json&url={}", encode(url)))
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        // oar2 is the vertical cover of a Short; 1..3 are frames taken from inside the video.
        let images = ["oar2", "hq1", "hq2", "hq3"].map(|n| format!("https://i.ytimg.com/vi/{id}/{n}.jpg")).to_vec();
        (data["title"].as_str().unwrap_or("").to_string(), images)
    } else if is_site(url, "instagram.com") {
        let html = String::from_utf8_lossy(&get(url)?).into_owned();
        let image = meta(&html, "og:image");
        (meta(&html, "og:title").unwrap_or_default(), image.into_iter().collect())
    } else {
        return Err("Підтримуються посилання https із TikTok, YouTube та Instagram".into());
    };

    let images: Vec<String> = images
        .iter()
        .filter_map(|u| get(u).ok())
        .map(|bytes| base64::engine::general_purpose::STANDARD.encode(bytes))
        .collect();
    Ok(json!({ "caption": caption, "images": images }))
}
