pub mod batch;
pub mod extract;
pub mod formats;
pub mod legacy;
pub mod models;
pub mod naming;
pub mod rar;
pub mod sample;
pub mod sevenz;
pub mod space;
pub mod store;

use models::{ExtractRequest, JobConfig, PreviewRow, Progress, Rule};
use serde_json::Value;
use std::fs;
use std::panic::{self, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, Once, PoisonError};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

#[derive(Default)]
struct Runner {
    cancel: Arc<AtomicBool>,
    running: Arc<AtomicBool>,
}

const STORES: [&str; 3] = ["history", "profiles", "settings"];

static MIGRATION: Once = Once::new();
/// Aviso de una migración fallida, pendiente de mostrarse una sola vez junto con la primera carga.
static MIGRATION_NOTICE: Mutex<Option<String>> = Mutex::new(None);

/// Carpeta de datos de la aplicación, tras traer (si hace falta) los almacenes del identificador anterior.
fn store_dir(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    if !STORES.contains(&name) {
        return Err(format!("Almacén desconocido: {name}"));
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // Una vez por arranque: trae los datos de la carpeta del identificador anterior. Si algo falla se avisa al usuario
    // (con la primera carga) y se reintenta en el siguiente arranque.
    MIGRATION.call_once(|| {
        let Some(parent) = dir.parent() else { return };
        let report = legacy::migrate(&dir, &parent.join(legacy::LEGACY_IDENTIFIER), &STORES);
        if !report.failed.is_empty() {
            let notice = format!("Problema al migrar los datos de la versión anterior: {}. Se reintentará al abrir la aplicación de nuevo.", report.failed.join("; "));
            *MIGRATION_NOTICE.lock().unwrap_or_else(PoisonError::into_inner) = Some(notice);
        }
    });
    Ok(dir)
}

#[tauri::command]
fn load_store(app: AppHandle, name: String) -> Result<store::Loaded, String> {
    let mut loaded = store::load(&store_dir(&app, &name)?, &name)?;
    let migration = MIGRATION_NOTICE.lock().unwrap_or_else(PoisonError::into_inner).take();
    if let Some(extra) = migration {
        loaded.notice = Some(match loaded.notice {
            Some(own) => format!("{own}\n{extra}"),
            None => extra,
        });
    }
    Ok(loaded)
}

#[tauri::command]
fn save_store(app: AppHandle, name: String, data: Value) -> Result<(), String> {
    store::save(&store_dir(&app, &name)?, &name, &data)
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

/// Espacio libre del volumen donde irá `path` (aunque la carpeta aún no exista); `None` si el sistema no lo informa.
#[tauri::command]
async fn free_space(path: String) -> Result<Option<u64>, String> {
    tauri::async_runtime::spawn_blocking(move || space::free_bytes(Path::new(&path)))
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
    let running = RunningGuard(state.running.clone());

    std::thread::spawn(move || {
        // Los analizadores de formatos procesan datos hostiles: un panic no debe dejar la aplicación bloqueada ni la
        // interfaz esperando un resultado que nunca llega.
        let outcome = panic::catch_unwind(AssertUnwindSafe(|| {
            batch::run_batch(&request, &cancel, &mut |p| emit_progress(&app, p))
        }));
        let finished = outcome.unwrap_or_else(|_| batch::aborted(&request));
        // Se libera antes de avisar: al recibir el resultado la interfaz puede lanzar otro lote enseguida.
        drop(running);
        if let Err(e) = app.emit("extract-finished", finished) {
            eprintln!("no se pudo emitir el resultado final: {e}");
        }
    });
    Ok(())
}

/// Marca la extracción como terminada al salir del hilo, también si este acaba por un panic.
struct RunningGuard(Arc<AtomicBool>);

impl Drop for RunningGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// Guarda texto (CSV) con BOM para que Excel respete los acentos. Solo escribe archivos `.csv`: la ruta llega desde
/// la interfaz y no debe poder usarse para escribir cualquier otro tipo de archivo.
#[tauri::command]
fn export_text(path: String, content: String) -> Result<(), String> {
    let is_csv = Path::new(&path).extension().is_some_and(|e| e.eq_ignore_ascii_case("csv"));
    if !is_csv {
        return Err("Solo se pueden exportar archivos .csv".into());
    }
    fs::write(path, format!("\u{FEFF}{content}")).map_err(|e| e.to_string())
}

/// La carpeta que se puede abrir: absoluta y existente. Una ruta relativa podría leerse como opción del programa que
/// la abre, y un archivo lo ejecutaría el sistema, por eso solo se aceptan carpetas.
fn openable_folder(path: &str) -> Result<&Path, String> {
    let folder = Path::new(path);
    if !folder.is_absolute() || !folder.is_dir() {
        return Err("La carpeta ya no existe".into());
    }
    Ok(folder)
}

/// Abre una carpeta en el explorador del sistema. Solo carpetas: con un archivo, el sistema lo ejecutaría.
///
/// Va en un hilo aparte: comprobar y abrir una carpeta de red lenta o caída puede tardar, y un comando síncrono
/// congelaría la ventana mientras tanto.
#[tauri::command]
async fn open_path(app: AppHandle, path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let folder = openable_folder(&path)?;
        app.opener().open_path(folder.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Runner::default())
        .invoke_handler(tauri::generate_handler![
            load_store,
            save_store,
            validate_pattern,
            test_label,
            expand_paths,
            preview_zips,
            free_space,
            create_sample_zips,
            start_extract,
            cancel_extract,
            export_text,
            open_path,
        ])
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| eprintln!("error al iniciar la aplicación: {e}"));
}

#[cfg(test)]
mod tests {
    use super::openable_folder;

    #[test]
    fn solo_se_abren_carpetas_absolutas_y_existentes() {
        let dir = tempfile::tempdir().unwrap();
        let carpeta = dir.path().to_string_lossy().into_owned();
        assert!(openable_folder(&carpeta).is_ok());

        let archivo = dir.path().join("a.txt");
        std::fs::write(&archivo, b"x").unwrap();
        for malo in [archivo.to_string_lossy().into_owned(), dir.path().join("no-existe").to_string_lossy().into_owned(), "relativa/carpeta".into(), "-opcion".into(), String::new()] {
            assert_eq!(openable_folder(&malo).unwrap_err(), "La carpeta ya no existe", "{malo:?}");
        }
    }
}
