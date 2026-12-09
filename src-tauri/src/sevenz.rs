//! Archivos 7-Zip (.7z), con o sin contraseña (cifrado AES-256, también de los nombres).
use crate::extract::{write_entry, Budget, ExtractError, Outcome};
use crate::formats::safe_relative;
use crate::models::Conflict;
use sevenz_rust2::{ArchiveReader, EntryDecision, Error as SzError, Password};
use std::fs::{self};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

fn password_of(password: Option<&str>) -> Password {
    password.map(Password::from).unwrap_or_else(Password::empty)
}

fn damaged(e: &SzError) -> String {
    format!("7z dañado o no válido ({e})")
}

fn classify(e: SzError, has_password: bool) -> ExtractError {
    match e {
        // Con los nombres cifrados, sin la clave ni siquiera se puede abrir el índice.
        SzError::PasswordRequired | SzError::MaybeBadPassword(_) if has_password => ExtractError::WrongPassword,
        SzError::PasswordRequired | SzError::MaybeBadPassword(_) => ExtractError::NeedsPassword,
        SzError::Io(e, _) | SzError::FileOpen(e, _) => ExtractError::Other(format!("Error de lectura: {e}")),
        other => ExtractError::Other(damaged(&other)),
    }
}

/// (archivos, bytes sin comprimir, ¿cifrado?). Con los nombres cifrados no se puede listar: se
/// informa como cifrado y sin conteo hasta tener la contraseña.
pub fn inspect(path: &Path) -> Result<(u64, u64, bool), String> {
    let reader = match ArchiveReader::open(path, Password::empty()) {
        Ok(r) => r,
        Err(SzError::PasswordRequired | SzError::MaybeBadPassword(_)) => return Ok((0, 0, true)),
        Err(e) => return Err(match classify(e, false) {
            ExtractError::Other(m) => m,
            _ => "7z dañado o no válido".into(),
        }),
    };
    let archive = reader.archive();
    let (mut entries, mut bytes, mut encrypted) = (0u64, 0u64, false);
    for (i, f) in archive.files.iter().enumerate() {
        if f.is_directory || f.is_anti_item {
            continue;
        }
        entries += 1;
        bytes = bytes.saturating_add(f.size());
        encrypted |= archive.is_file_encrypted(i);
    }
    Ok((entries, bytes, encrypted))
}

/// Lee por completo la primera entrada cifrada: así una contraseña incorrecta se detecta antes de escribir nada.
/// Es cancelable y respeta los mismos topes que la extracción.
fn validate_password(path: &Path, password: &str, target: &str, cancel: &AtomicBool) -> Result<(), ExtractError> {
    let mut reader = ArchiveReader::open(path, Password::from(password)).map_err(|e| classify(e, true))?;
    let mut budget = Budget::absolute();
    let mut verified = false;
    let mut failure: Option<ExtractError> = None;
    let result = reader.for_each_entries_with_decision(|entry, data| {
        if entry.name != target {
            return Ok(EntryDecision::Continue);
        }
        let mut buf = [0u8; 64 * 1024];
        loop {
            if cancel.load(Ordering::Relaxed) {
                failure = Some(ExtractError::Cancelled);
                return Ok(EntryDecision::Stop);
            }
            match data.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if let Err(e) = budget.add(n as u64) {
                        failure = Some(e);
                        return Ok(EntryDecision::Stop);
                    }
                }
                // Con una clave incorrecta, LZMA/AES produce datos inválidos y la lectura falla: eso se detecta aquí.
                Err(e) => return Err(SzError::MaybeBadPassword(e)),
            }
        }
        verified = true;
        Ok(EntryDecision::Stop)
    });
    if let Some(e) = failure {
        return Err(e);
    }
    match result {
        Ok(()) if verified => Ok(()),
        Ok(()) => Err(ExtractError::Other("7z dañado o no válido (no se encontró la entrada cifrada)".into())),
        Err(e) => Err(classify(e, true)),
    }
}

pub fn extract(
    path: &Path,
    out_dir: &Path,
    conflict: Conflict,
    password: Option<&str>,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(u64, u64),
) -> Result<Outcome, ExtractError> {
    let has_password = password.is_some();
    let mut reader = ArchiveReader::open(path, password_of(password)).map_err(|e| classify(e, has_password))?;

    let mut budget = Budget::absolute();
    let (total, first_encrypted) = {
        let archive = reader.archive();
        let streams = || archive.files.iter().filter(|f| !f.is_directory && !f.is_anti_item);
        let total = streams().count() as u64;
        let declared = streams().fold(0u64, |acc, f| acc.saturating_add(f.size()));
        budget.check(archive.files.len() as u64, declared)?;
        let first = archive
            .files
            .iter()
            .enumerate()
            .find(|(i, f)| f.has_stream && archive.is_file_encrypted(*i))
            .map(|(_, f)| f.name.clone());
        (total, first)
    };
    if let Some(target) = &first_encrypted {
        let pw = password.ok_or(ExtractError::NeedsPassword)?;
        validate_password(path, pw, target, cancel)?;
    }

    fs::create_dir_all(out_dir)?;
    on_progress(0, total);

    let (mut files, mut skipped, mut seen) = (0u64, 0u64, 0u64);
    let mut failure: Option<ExtractError> = None;
    let outcome = reader.for_each_entries_with_decision(|entry, mut data| {
        if cancel.load(Ordering::Relaxed) {
            failure = Some(ExtractError::Cancelled);
            return Ok(EntryDecision::Stop);
        }
        if entry.is_anti_item {
            return Ok(EntryDecision::Continue);
        }
        let Some(relative) = safe_relative(&entry.name) else {
            skipped += 1;
            if !entry.is_directory {
                seen += 1;
                on_progress(seen, total);
            }
            return Ok(EntryDecision::Continue);
        };
        let target = out_dir.join(relative);

        let step = (|| -> Result<(), ExtractError> {
            if entry.is_directory {
                fs::create_dir_all(&target)?;
                return Ok(());
            }
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent)?;
            }
            if write_entry(&target, conflict, &mut data, &mut budget, cancel)? {
                files += 1;
            } else {
                skipped += 1;
            }
            seen += 1;
            on_progress(seen, total);
            Ok(())
        })();
        match step {
            Ok(()) => Ok(EntryDecision::Continue),
            Err(e) => {
                failure = Some(e);
                Ok(EntryDecision::Stop)
            }
        }
    });

    if let Some(e) = failure {
        return Err(e);
    }
    outcome.map_err(|e| classify(e, has_password))?;
    Ok(Outcome { files, skipped })
}
