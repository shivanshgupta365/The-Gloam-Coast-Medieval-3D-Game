use serde_json::Value;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, WebviewWindow};

const MAX_SAVE_BYTES: usize = 4 * 1024 * 1024;
const MAX_LOG_MESSAGE_BYTES: usize = 16 * 1024;
const MAX_LOG_BYTES: u64 = 5 * 1024 * 1024;

fn io_error(context: &str, error: impl std::fmt::Display) -> String {
    format!("{context}: {error}")
}

fn app_data_directory(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|error| io_error("Unable to resolve app data directory", error))
}

fn validate_slot(slot: &str) -> Result<(), String> {
    if slot.is_empty()
        || slot.len() > 32
        || !slot
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
    {
        return Err("Save slot must contain 1-32 ASCII letters, digits, '-' or '_'".into());
    }
    Ok(())
}

fn save_path(app: &AppHandle, slot: &str) -> Result<PathBuf, String> {
    validate_slot(slot)?;
    Ok(app_data_directory(app)?
        .join("saves")
        .join(format!("{slot}.json")))
}

fn sync_parent(path: &Path) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Save path has no parent directory".to_string())?;
    File::open(parent)
        .and_then(|directory| directory.sync_all())
        .map_err(|error| io_error("Unable to sync save directory", error))
}

#[tauri::command]
fn read_saved_game(app: AppHandle, slot: String) -> Result<Option<String>, String> {
    let path = save_path(&app, &slot)?;
    if !path.exists() {
        return Ok(None);
    }
    let metadata =
        fs::metadata(&path).map_err(|error| io_error("Unable to inspect saved game", error))?;
    if metadata.len() > MAX_SAVE_BYTES as u64 {
        return Err("Saved game exceeds the 4 MiB safety limit".into());
    }
    let contents =
        fs::read_to_string(&path).map_err(|error| io_error("Unable to read saved game", error))?;
    serde_json::from_str::<Value>(&contents)
        .map_err(|error| io_error("Saved game is not valid JSON", error))?;
    Ok(Some(contents))
}

#[tauri::command]
fn write_saved_game_atomic(app: AppHandle, slot: String, contents: String) -> Result<(), String> {
    if contents.len() > MAX_SAVE_BYTES {
        return Err("Saved game exceeds the 4 MiB safety limit".into());
    }
    serde_json::from_str::<Value>(&contents)
        .map_err(|error| io_error("Refusing to store invalid save JSON", error))?;

    let path = save_path(&app, &slot)?;
    let parent = path
        .parent()
        .ok_or_else(|| "Save path has no parent directory".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| io_error("Unable to create save directory", error))?;

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| io_error("System clock error", error))?
        .as_nanos();
    let temporary = parent.join(format!(".{slot}-{}-{stamp}.tmp", std::process::id()));
    let backup = parent.join(format!("{slot}.backup.json"));

    let write_result = (|| -> Result<(), String> {
        let mut file = OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&temporary)
            .map_err(|error| io_error("Unable to create temporary save", error))?;
        file.write_all(contents.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|error| io_error("Unable to flush temporary save", error))?;

        if path.exists() {
            fs::copy(&path, &backup)
                .map_err(|error| io_error("Unable to create save backup", error))?;
        }
        fs::rename(&temporary, &path)
            .map_err(|error| io_error("Unable to commit saved game", error))?;
        sync_parent(&path)
    })();

    if write_result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    write_result
}

#[tauri::command]
fn export_directory(app: AppHandle, kind: String) -> Result<String, String> {
    let directory_name = match kind.as_str() {
        "screenshots" => "Screenshots",
        "videos" => "Videos",
        _ => return Err("Export kind must be 'screenshots' or 'videos'".into()),
    };
    let path = app_data_directory(&app)?
        .join("Exports")
        .join(directory_name);
    fs::create_dir_all(&path)
        .map_err(|error| io_error("Unable to create export directory", error))?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
fn set_fullscreen(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    window
        .set_fullscreen(enabled)
        .map_err(|error| io_error("Unable to change fullscreen state", error))
}

fn diagnostic_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_directory(app)?.join("Logs").join("desktop.log"))
}

#[tauri::command]
fn diagnostic_log_path(app: AppHandle) -> Result<String, String> {
    Ok(diagnostic_path(&app)?.to_string_lossy().into_owned())
}

#[tauri::command]
fn append_diagnostic_log(app: AppHandle, message: String) -> Result<(), String> {
    if message.len() > MAX_LOG_MESSAGE_BYTES {
        return Err("Diagnostic message exceeds the 16 KiB safety limit".into());
    }
    let path = diagnostic_path(&app)?;
    let parent = path
        .parent()
        .ok_or_else(|| "Diagnostic path has no parent directory".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|error| io_error("Unable to create log directory", error))?;

    if fs::metadata(&path)
        .map(|metadata| metadata.len())
        .unwrap_or(0)
        > MAX_LOG_BYTES
    {
        let rotated = parent.join("desktop.previous.log");
        let _ = fs::remove_file(&rotated);
        fs::rename(&path, rotated)
            .map_err(|error| io_error("Unable to rotate diagnostic log", error))?;
    }

    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| io_error("System clock error", error))?
        .as_secs();
    let sanitized = message.replace(['\r', '\n'], " ");
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|error| io_error("Unable to open diagnostic log", error))?;
    writeln!(file, "{timestamp} {sanitized}")
        .and_then(|_| file.flush())
        .map_err(|error| io_error("Unable to write diagnostic log", error))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            read_saved_game,
            write_saved_game_atomic,
            export_directory,
            set_fullscreen,
            diagnostic_log_path,
            append_diagnostic_log,
        ])
        .run(tauri::generate_context!())
        .expect("The Gloam Coast desktop runtime failed");
}

#[cfg(test)]
mod tests {
    use super::validate_slot;

    #[test]
    fn save_slots_reject_path_traversal_and_unbounded_names() {
        for valid in ["autosave", "manual-1", "checkpoint_02"] {
            assert!(
                validate_slot(valid).is_ok(),
                "slot should be valid: {valid}"
            );
        }
        for invalid in ["", "../escape", "nested/save", "space name"] {
            assert!(
                validate_slot(invalid).is_err(),
                "slot should be rejected: {invalid}"
            );
        }
        assert!(validate_slot(&"a".repeat(33)).is_err());
    }
}
