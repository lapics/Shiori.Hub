//! Discord Rich Presence over the local pipe the Discord client listens on.
use serde_json::{json, Value};
use std::{fs::{File, OpenOptions}, io::{Read, Write}, sync::Mutex};

static PIPE: Mutex<Option<File>> = Mutex::new(None);

fn send(pipe: &mut File, op: u32, body: &Value) -> Result<Value, String> {
    let data = body.to_string().into_bytes();
    let mut frame = op.to_le_bytes().to_vec();
    frame.extend((data.len() as u32).to_le_bytes());
    frame.extend(data);
    pipe.write_all(&frame).map_err(|e| e.to_string())?;

    let mut head = [0u8; 8];
    pipe.read_exact(&mut head).map_err(|e| e.to_string())?;
    let length = u32::from_le_bytes([head[4], head[5], head[6], head[7]]) as usize;
    let mut reply = vec![0u8; length.min(65_536)];
    pipe.read_exact(&mut reply).map_err(|e| e.to_string())?;
    let reply: Value = serde_json::from_slice(&reply).map_err(|e| e.to_string())?;
    // Opcode 2 closes the connection and says why (a wrong application ID, for example).
    if u32::from_le_bytes([head[0], head[1], head[2], head[3]]) == 2 || reply["evt"] == "ERROR" {
        return Err(reply["message"].as_str().or(reply["data"]["message"].as_str()).unwrap_or("Discord відмовив").to_string());
    }
    Ok(reply)
}

fn connect(client_id: &str) -> Result<File, String> {
    let mut pipe = (0..10)
        .find_map(|n| OpenOptions::new().read(true).write(true).open(format!(r"\\.\pipe\discord-ipc-{n}")).ok())
        .ok_or("Discord не запущений")?;
    send(&mut pipe, 0, &json!({ "v": 1, "client_id": client_id }))?;
    Ok(pipe)
}

/// `activity: null` removes the status.
#[tauri::command]
pub async fn discord_presence(client_id: String, activity: Value) -> Result<(), String> {
    let mut slot = PIPE.lock().map_err(|e| e.to_string())?;
    if slot.is_none() {
        if activity.is_null() {
            return Ok(());
        }
        *slot = Some(connect(&client_id)?);
    }
    let request = json!({
        "cmd": "SET_ACTIVITY",
        "args": { "pid": std::process::id(), "activity": activity },
        "nonce": std::time::UNIX_EPOCH.elapsed().map_or(0, |d| d.as_nanos()).to_string(),
    });
    let result = send(slot.as_mut().expect("connected above"), 1, &request);
    // Discord may have been restarted: connect again on the next call.
    if result.is_err() {
        *slot = None;
    }
    result.map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Needs a running Discord: `cargo test -- --ignored`. A made-up ID must be refused with a reason.
    #[test]
    #[ignore]
    fn talks_to_the_running_client() {
        let error = connect("1").unwrap_err();
        println!("Discord answered: {error}");
        assert!(!error.contains("не запущений"));
    }
}
