//! Pages of animefillerlist.com, fetched here because the site does not allow requests from the interface.
use std::time::Duration;

/// The list of all shows (empty slug) or the episode table of one.
#[tauri::command]
pub async fn filler_page(slug: String) -> Result<String, String> {
    if !slug.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '%') {
        return Err("невірна адреса".into());
    }
    let mut url = String::from("https://www.animefillerlist.com/shows");
    if !slug.is_empty() {
        url.push('/');
        url.push_str(&slug);
    }
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(20)))
        .build()
        .into();
    let mut response = agent.get(&url).header("User-Agent", "Shiori.Hub").call().map_err(|e| e.to_string())?;
    response.body_mut().read_to_string().map_err(|e| e.to_string())
}
