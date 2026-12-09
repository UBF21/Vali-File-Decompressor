//! Archivos WinRAR (.rar), con o sin contraseña. Solo lectura: la extracción usa la biblioteca oficial UnRAR.
use crate::extract::{stage, Budget, ExtractError, Outcome};
use crate::formats::safe_relative;
use crate::models::Conflict;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use unrar::error::{Code, UnrarError};
use unrar::{Archive, FileHeader};

/// UnRAR recibe la clave como texto «ANSI» del sistema (en Windows, la página de códigos activa, p. ej. 1252) y no
/// como UTF-8: «ñandú» en UTF-8 se leería como otra clave y daría «contraseña incorrecta». Se convierte aquí.
#[cfg(windows)]
fn unrar_password(password: &str) -> Result<Vec<u8>, ExtractError> {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn WideCharToMultiByte(page: u32, flags: u32, wide: *const u16, wide_len: i32, out: *mut u8, out_len: i32, default: *const u8, used_default: *mut i32) -> i32;
    }
    let wide: Vec<u16> = password.encode_utf16().collect();
    if wide.is_empty() {
        return Ok(Vec::new());
    }
    let mut used_default = 0i32;
    let wide_len = wide.len() as i32;
    // SAFETY: llamadas de la API de Windows con búferes propios y longitudes consistentes; la primera mide, la segunda llena.
    let size = unsafe { WideCharToMultiByte(0, 0, wide.as_ptr(), wide_len, std::ptr::null_mut(), 0, std::ptr::null(), &mut used_default) };
    let mut out = vec![0u8; size.max(0) as usize];
    let written = unsafe { WideCharToMultiByte(0, 0, wide.as_ptr(), wide_len, out.as_mut_ptr(), size, std::ptr::null(), &mut used_default) };
    if size <= 0 || written != size || used_default != 0 {
        return Err(ExtractError::Other("La contraseña tiene caracteres que no se pueden usar con archivos RAR en este equipo".into()));
    }
    Ok(out)
}

#[cfg(not(windows))]
fn unrar_password(password: &str) -> Result<Vec<u8>, ExtractError> {
    Ok(password.as_bytes().to_vec())
}

fn open<'a>(path: &'a Path, password: Option<&'a [u8]>) -> Archive<'a> {
    match password {
        Some(pw) => Archive::with_password(path, pw),
        None => Archive::new(path),
    }
}

fn classify(e: UnrarError, has_password: bool) -> ExtractError {
    match e.code {
        Code::MissingPassword => ExtractError::NeedsPassword,
        Code::BadPassword => ExtractError::WrongPassword,
        // RAR antiguos no traen verificación de contraseña: una clave mala aparece como datos corruptos.
        Code::BadData if has_password => ExtractError::WrongPassword,
        _ => ExtractError::Other(format!("RAR dañado o no válido ({e})")),
    }
}

fn list(path: &Path, password: Option<&[u8]>) -> Result<Vec<FileHeader>, UnrarError> {
    open(path, password).open_for_listing()?.collect()
}

/// (archivos, bytes sin comprimir, ¿cifrado?). Con los nombres cifrados solo se sabe que está cifrado.
pub fn inspect(path: &Path) -> Result<(u64, u64, bool), String> {
    match list(path, None) {
        Ok(headers) => {
            let files = headers.iter().filter(|h| h.is_file());
            let (mut entries, mut bytes, mut encrypted) = (0u64, 0u64, false);
            for h in files {
                entries += 1;
                bytes = bytes.saturating_add(h.unpacked_size);
                encrypted |= h.is_encrypted();
            }
            Ok((entries, bytes, encrypted))
        }
        Err(e) if e.code == Code::MissingPassword => Ok((0, 0, true)),
        Err(e) => Err(match classify(e, false) {
            ExtractError::Other(m) => m,
            _ => "RAR dañado o no válido".into(),
        }),
    }
}

/// Prueba la primera entrada cifrada: una contraseña incorrecta se detecta antes de escribir nada.
fn validate_password(path: &Path, password: &[u8]) -> Result<(), ExtractError> {
    let mut archive = open(path, Some(password)).open_for_processing().map_err(|e| classify(e, true))?;
    while let Some(header) = archive.read_header().map_err(|e| classify(e, true))? {
        if header.entry().is_file() && header.entry().is_encrypted() {
            return header.test().map(|_| ()).map_err(|e| classify(e, true));
        }
        archive = header.skip().map_err(|e| classify(e, true))?;
    }
    Ok(())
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
    let password = password.map(unrar_password).transpose()?;
    // Un byte nulo no cabe en el texto C de UnRAR (haría fallar la biblioteca): nunca puede ser la clave de un RAR.
    if password.as_ref().is_some_and(|pw| pw.contains(&0)) {
        return Err(ExtractError::WrongPassword);
    }
    let password = password.as_deref();
    let headers = list(path, password).map_err(|e| classify(e, has_password))?;
    let total = headers.iter().filter(|h| h.is_file()).count() as u64;
    let mut budget = Budget::absolute();
    let declared = headers.iter().filter(|h| h.is_file()).fold(0u64, |acc, h| acc.saturating_add(h.unpacked_size));
    budget.check(headers.len() as u64, declared)?;
    // Con una entrada cifrada ya validada, un BadData posterior son datos dañados, no una clave incorrecta.
    let key_verified = headers.iter().any(|h| h.is_file() && h.is_encrypted());
    if key_verified {
        validate_password(path, password.ok_or(ExtractError::NeedsPassword)?)?;
    }
    let guess_wrong_password = has_password && !key_verified;

    fs::create_dir_all(out_dir)?;
    on_progress(0, total);

    let (mut files, mut skipped, mut seen) = (0u64, 0u64, 0u64);
    let mut archive = open(path, password).open_for_processing().map_err(|e| classify(e, guess_wrong_password))?;
    // La cancelación se atiende entre entradas: la biblioteca extrae cada archivo de una sola vez.
    while let Some(header) = archive.read_header().map_err(|e| classify(e, guess_wrong_password))? {
        if cancel.load(Ordering::Relaxed) {
            return Err(ExtractError::Cancelled);
        }
        let entry = header.entry();
        let is_file = entry.is_file();
        let relative = safe_relative(&entry.filename.to_string_lossy());
        let Some(relative) = relative else {
            skipped += 1;
            if is_file {
                seen += 1;
                on_progress(seen, total);
            }
            archive = header.skip().map_err(|e| classify(e, guess_wrong_password))?;
            continue;
        };
        let target = out_dir.join(relative);

        if !is_file {
            if entry.is_directory() {
                fs::create_dir_all(&target)?;
            } else {
                // Enlaces simbólicos y otras entradas especiales: no se crean, y se cuentan como omitidas.
                skipped += 1;
            }
            archive = header.skip().map_err(|e| classify(e, guess_wrong_password))?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        archive = match stage(&target, conflict)? {
            Some((placeholder, staged)) => {
                // Se reserva el nombre con la política de conflictos y UnRAR escribe el contenido encima.
                drop(placeholder);
                match header.extract_to(staged.path()) {
                    Ok(next) => {
                        // La biblioteca extrae cada archivo de una vez: se contabiliza lo escrito de verdad.
                        let counted = fs::metadata(staged.path())
                            .map_err(ExtractError::from)
                            .and_then(|m| budget.add(m.len()));
                        if let Err(e) = counted {
                            staged.abort();
                            return Err(e);
                        }
                        staged.commit()?;
                        files += 1;
                        next
                    }
                    Err(e) => {
                        // Sin esto quedaría el archivo reservado vacío, que «Omitir» respetaría para siempre, o se
                        // habría perdido el que había antes con «Reemplazar».
                        staged.abort();
                        return Err(classify(e, guess_wrong_password));
                    }
                }
            }
            None => {
                skipped += 1;
                header.skip().map_err(|e| classify(e, guess_wrong_password))?
            }
        };
        seen += 1;
        on_progress(seen, total);
    }
    Ok(Outcome { files, skipped })
}
