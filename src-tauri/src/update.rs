//! One-click updates from the GitHub releases of this project.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::Duration;
use tauri::AppHandle;

const LATEST: &str = "https://api.github.com/repos/lapics/Shiori.Hub/releases/latest";
const PAGE: &str = "https://github.com/lapics/Shiori.Hub/releases/latest";
const ASSET: &str = "Shiori.Hub-setup.exe";

fn get(url: &str, seconds: u64) -> Result<Vec<u8>, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(seconds)))
        .build()
        .into();
    let mut response = agent.get(url).header("User-Agent", "Shiori.Hub").call().map_err(|e| e.to_string())?;
    response.body_mut().with_config().limit(200_000_000).read_to_vec().map_err(|e| e.to_string())
}

fn latest() -> Result<Value, String> {
    serde_json::from_slice(&get(LATEST, 20)?).map_err(|e| e.to_string())
}

fn numbers(version: &str) -> Vec<u32> {
    version.trim_start_matches('v').split('.').map(|part| part.parse().unwrap_or(0)).collect()
}

/// The installer leaves its uninstaller next to the program; a portable folder has none.
/// On a phone there is nothing of the kind either: a new version is downloaded by hand.
fn installed() -> bool {
    std::env::current_exe().ok().and_then(|exe| Some(exe.parent()?.join("uninstall.exe").exists())).unwrap_or(false)
}

/// The installer of the release, checked against the hash GitHub publishes for it.
fn download(release: &Value) -> Result<Vec<u8>, String> {
    let asset = release["assets"].as_array().and_then(|list| list.iter().find(|a| a["name"] == ASSET))
        .ok_or("у релізі немає установника")?;
    let url = asset["browser_download_url"].as_str().ok_or("у релізі немає установника")?;
    let expected = asset["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).ok_or("немає контрольної суми")?;
    let bytes = get(url, 600)?;
    let actual: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
    if actual != expected {
        return Err("файл пошкоджений, спробуйте ще раз".into());
    }
    Ok(bytes)
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Value, String> {
    let current = app.package_info().version.to_string();
    let release = latest()?;
    let version = release["tag_name"].as_str().unwrap_or("").trim_start_matches('v').to_string();
    let newer = numbers(&version) > numbers(&current);
    Ok(json!({ "current": current, "version": version, "newer": newer, "installed": installed() }))
}

/// An installed copy updates itself and restarts; a portable one opens the download page.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    if !installed() {
        return crate::open_url(&app, PAGE);
    }
    let bytes = download(&latest()?)?;
    let file = std::env::temp_dir().join(ASSET);
    std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
    // /P shows only a progress bar, /R starts the new version afterwards.
    std::process::Command::new(&file).args(["/P", "/R"]).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn newer_versions() {
        assert!(numbers("v0.2.0") > numbers("0.1.0"));
        assert!(numbers("0.10.0") > numbers("0.9.9"));
        assert!(!(numbers("v0.2.0") > numbers("0.2.0")));
    }

    /// Network: `cargo test -- --ignored`
    #[test]
    #[ignore]
    fn downloads_and_verifies_the_published_installer() {
        let bytes = download(&latest().unwrap()).unwrap();
        assert!(bytes.starts_with(b"MZ"));
    }
}
