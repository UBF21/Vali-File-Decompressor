//! Orquestación de un lote completo, sin depender de Tauri: la usa la app y las pruebas e2e.
use crate::extract::{self, ExtractError};
use crate::models::{ExtractRequest, Finished, ItemResult, Progress};
use crate::naming;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

fn is_archive(path: &Path) -> bool {
    crate::formats::has_supported_extension(path)
}

fn collect_zips(path: &Path, depth: u8, out: &mut Vec<String>) {
    if path.is_dir() {
        if depth == 0 {
            return;
        }
        if let Ok(entries) = fs::read_dir(path) {
            for entry in entries.flatten() {
                collect_zips(&entry.path(), depth - 1, out);
            }
        }
    } else if is_archive(path) {
        out.push(path.to_string_lossy().into_owned());
    }
}

/// Expande carpetas a la lista de archivos .zip, .7z y .rar que contienen (hasta 8 niveles), sin repetidos y ordenada.
pub fn expand_paths(paths: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    for p in paths {
        collect_zips(Path::new(p), 8, &mut out);
    }
    out.sort();
    out.dedup();
    out
}

fn cancelled_progress(index: usize, path: &str) -> Progress {
    Progress {
        index,
        path: path.to_string(),
        status: "cancelled",
        done_files: 0,
        total_files: 0,
        message: None,
        out_dir: None,
    }
}

fn cancelled_result(path: &str) -> ItemResult {
    ItemResult {
        path: path.to_string(),
        status: "cancelled",
        files: 0,
        skipped: 0,
        message: None,
        out_dir: None,
    }
}

/// Resultado de un lote que terminó por un fallo interno inesperado (un panic): no se sabe qué quedó hecho, así que
/// cada archivo se marca con error y se indica revisar la carpeta de destino, en vez de dejar la interfaz esperando.
pub fn aborted(request: &ExtractRequest) -> Finished {
    let message = "Error interno inesperado durante el lote. Revisa la carpeta de destino antes de reintentar.";
    Finished {
        batch_root: naming::batch_root(&request.config).to_string_lossy().into_owned(),
        cancelled: false,
        results: request
            .items
            .iter()
            .map(|item| ItemResult {
                path: item.clone(),
                status: "error",
                files: 0,
                skipped: 0,
                message: Some(message.into()),
                out_dir: None,
            })
            .collect(),
    }
}

/// Procesa los zips en orden. `emit` recibe el avance; el resultado final incluye cada zip.
pub fn run_batch(
    request: &ExtractRequest,
    cancel: &AtomicBool,
    emit: &mut dyn FnMut(Progress),
) -> Finished {
    let cfg = &request.config;
    let mut results: Vec<ItemResult> = Vec::with_capacity(request.items.len());
    let mut cancelled = false;

    for (index, item) in request.items.iter().enumerate() {
        let zip_path = Path::new(item);
        let out_dir = naming::plan(zip_path, cfg).out_dir;
        let out_str = out_dir.to_string_lossy().into_owned();

        if cancelled || cancel.load(Ordering::Relaxed) {
            cancelled = true;
            results.push(cancelled_result(item));
            emit(cancelled_progress(index, item));
            continue;
        }

        let mut last = Instant::now();
        let mut on_progress = |done: u64, total: u64| {
            if done == 0 || done == total || last.elapsed() >= Duration::from_millis(80) {
                last = Instant::now();
                emit(Progress {
                    index,
                    path: item.clone(),
                    status: "running",
                    done_files: done,
                    total_files: total,
                    message: None,
                    out_dir: None,
                });
            }
        };

        let password = request.passwords.get(item).map(String::as_str);
        let outcome = extract::extract_one(
            zip_path,
            &out_dir,
            cfg.conflict,
            password.filter(|p| !p.is_empty()),
            cancel,
            &mut on_progress,
        );

        let (status, files, skipped, mut message): (&'static str, u64, u64, Option<String>) =
            match outcome {
                Ok(o) => ("done", o.files, o.skipped, None),
                Err(ExtractError::NeedsPassword) => {
                    ("needs-password", 0, 0, Some("Requiere contraseña".into()))
                }
                Err(ExtractError::WrongPassword) => {
                    ("wrong-password", 0, 0, Some("Contraseña incorrecta".into()))
                }
                Err(ExtractError::Cancelled) => {
                    cancelled = true;
                    ("cancelled", 0, 0, None)
                }
                Err(ExtractError::Other(m)) => ("error", 0, 0, Some(m)),
            };

        if status == "done" {
            if skipped > 0 {
                message = Some(format!("{skipped} entradas omitidas (ya existían o ruta insegura)"));
            }
            if cfg.move_originals {
                if let Err(e) = extract::move_original(zip_path) {
                    message = Some(format!("Extraído, pero no se pudo mover el original: {e}"));
                }
            }
        }

        let shown_dir = (status == "done").then(|| out_str.clone());
        emit(Progress {
            index,
            path: item.clone(),
            status,
            done_files: files,
            total_files: files,
            message: message.clone(),
            out_dir: shown_dir.clone(),
        });
        results.push(ItemResult {
            path: item.clone(),
            status,
            files,
            skipped,
            message,
            out_dir: shown_dir,
        });
    }

    Finished {
        batch_root: naming::batch_root(cfg).to_string_lossy().into_owned(),
        cancelled,
        results,
    }
}
