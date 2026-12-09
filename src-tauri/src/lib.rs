pub mod batch;
pub mod extract;
pub mod formats;
pub mod legacy;
pub mod models;
pub mod naming;
pub mod rar;
pub mod sample;
pub mod sevenz;

use models::{ExtractRequest, JobConfig, PreviewRow, Progress, Rule};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct Runner {
    cancel: Arc<AtomicBool>,
    running: Arc<AtomicBool>,
}

const STORES: [&str; 3] = ["history", "profiles", "settings"];

fn store_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    if !STORES.contains(&name) {
        return Err(format!("Almacén desconocido: {name}"));
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // Una sola vez: trae el historial y los perfiles de la carpeta del identificador anterior.
    if let Some(parent) = dir.parent() {
        legacy::migrate(&dir, &parent.join(legacy::LEGACY_IDENTIFIER), &STORES);
    }
    Ok(dir.join(format!("{name}.json")))
}

#[tauri::command]
fn load_store(app: AppHandle, name: String) -> Result<Value, String> {
    let path = store_path(&app, &name)?;
    if !path.exists() {
        return Ok(Value::Null);
    }
    let text = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| format!("{name}.json está dañado: {e}"))
}

#[tauri::command]
fn save_store(app: AppHandle, name: String, data: Value) -> Result<(), String> {
    let path = store_path(&app, &name)?;
    let text = serde_json::to_string_pretty(&data).map_err(|e| e.to_string())?;
    // Escribe a un temporal y renombra para no dejar el archivo a medias.
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

#[tauri::command]
fn validate_pattern(pattern: String) -> Result<(), String> {
    naming::compile(&pattern).map(|_| ())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LabelTest {
    label: String,
    rule: Option<String>,
}

/// Aplica las reglas a un nombre de zip de ejemplo, con el mismo motor de la extracción.
#[tauri::command]
fn test_label(name: String, rules: Vec<Rule>, fallback: String) -> LabelTest {
    let (label, rule) = naming::resolve_label(&name, &rules, &fallback);
    LabelTest {
        label: label.to_string_lossy().replace('\\', "/"),
        rule,
    }
}


/// Expande carpetas arrastradas a la lista de .zip que contienen.
#[tauri::command]
async fn expand_paths(paths: Vec<String>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || batch::expand_paths(&paths))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn preview_zips(items: Vec<String>, config: JobConfig) -> Result<Vec<PreviewRow>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        items.iter().map(|p| extract::inspect(p, &config)).collect()
    })
    .await
    .map_err(|e| e.to_string())
}

/// Crea los zips de práctica de la bienvenida en una carpeta temporal.
#[tauri::command]
async fn create_sample_zips() -> Result<sample::SampleSet, String> {
    let dir = std::env::temp_dir().join(sample::FOLDER);
    tauri::async_runtime::spawn_blocking(move || sample::create(&dir))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn cancel_extract(state: State<Runner>) {
    state.cancel.store(true, Ordering::Relaxed);
}

fn emit_progress(app: &AppHandle, p: Progress) {
    // Si la ventana ya no existe no hay a quién avisar; la extracción sigue igual.
    if let Err(e) = app.emit("extract-progress", p) {
        eprintln!("no se pudo emitir progreso: {e}");
    }
}

#[tauri::command]
fn start_extract(
    app: AppHandle,
    state: State<Runner>,
    request: ExtractRequest,
) -> Result<(), String> {
    if state.running.swap(true, Ordering::SeqCst) {
        return Err("Ya hay una extracción en curso".into());
    }
    state.cancel.store(false, Ordering::SeqCst);
    let cancel = state.cancel.clone();
    let running = state.running.clone();

    std::thread::spawn(move || {
        let finished = batch::run_batch(&request, &cancel, &mut |p| emit_progress(&app, p));
        running.store(false, Ordering::SeqCst);
        if let Err(e) = app.emit("extract-finished", finished) {
            eprintln!("no se pudo emitir el resultado final: {e}");
        }
    });
    Ok(())
}

/// Guarda texto (CSV) con BOM para que Excel respete los acentos.
#[tauri::command]
fn export_text(path: String, content: String) -> Result<(), String> {
    fs::write(path, format!("\u{FEFF}{content}")).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    if !Path::new(&path).exists() {
        return Err("La carpeta ya no existe".into());
    }
    let program = if cfg!(target_os = "windows") {
        "explorer"
    } else if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    std::process::Command::new(program)
        .arg(&path)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Runner::default())
        .invoke_handler(tauri::generate_handler![
            load_store,
            save_store,
            validate_pattern,
            test_label,
            expand_paths,
            preview_zips,
            create_sample_zips,
            start_extract,
            cancel_extract,
            export_text,
            open_path,
        ])
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| eprintln!("error al iniciar la aplicación: {e}"));
}
