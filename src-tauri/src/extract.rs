use crate::formats::{self, Format};
use crate::models::{Conflict, JobConfig, PreviewRow};
use crate::{rar, sevenz};
use crate::naming::{plan, zip_stem};
use std::fs::{self, File, OpenOptions};
use std::io::{self, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use zip::result::ZipError;
use zip::ZipArchive;

pub enum ExtractError {
    NeedsPassword,
    WrongPassword,
    Cancelled,
    Other(String),
}

impl From<io::Error> for ExtractError {
    fn from(e: io::Error) -> Self {
        ExtractError::Other(format!("Error de disco: {e}"))
    }
}

fn zip_error(e: ZipError) -> ExtractError {
    match e {
        ZipError::InvalidPassword => ExtractError::WrongPassword,
        ZipError::Io(e) => ExtractError::Other(format!("Error de lectura: {e}")),
        other => ExtractError::Other(format!("ZIP dañado o no válido ({other})")),
    }
}

pub struct Outcome {
    pub files: u64,
    pub skipped: u64,
}

/// Lee solo el índice del zip: sin descomprimir nada.
pub fn inspect(path: &str, cfg: &JobConfig) -> PreviewRow {
    let p = Path::new(path);
    let pl = plan(p, cfg);
    let mut row = PreviewRow {
        path: path.to_string(),
        file_name: p
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        size_bytes: fs::metadata(p).map(|m| m.len()).unwrap_or(0),
        entries: 0,
        uncompressed_bytes: 0,
        encrypted: false,
        format: formats::detect(p).map(formats::label).unwrap_or("ZIP"),
        label: pl.label.to_string_lossy().into_owned(),
        rule: pl.rule,
        out_dir: pl.out_dir.to_string_lossy().into_owned(),
        error: None,
    };

    match formats::detect(p) {
        Some(Format::SevenZ) => fill_row(&mut row, sevenz::inspect(p)),
        Some(Format::Rar) => fill_row(&mut row, rar::inspect(p)),
        _ => inspect_zip(p, &mut row),
    }
    row
}

fn fill_row(row: &mut PreviewRow, info: Result<(u64, u64, bool), String>) {
    match info {
        Ok((entries, bytes, encrypted)) => {
            row.entries = entries;
            row.uncompressed_bytes = bytes;
            row.encrypted = encrypted;
        }
        Err(m) => row.error = Some(m),
    }
}

fn inspect_zip(p: &Path, row: &mut PreviewRow) {
    let archive = File::open(p)
        .map_err(|e| ExtractError::Other(format!("No se pudo abrir: {e}")))
        .and_then(|f| ZipArchive::new(f).map_err(zip_error));
    let mut archive = match archive {
        Ok(a) => a,
        Err(ExtractError::Other(m)) => {
            row.error = Some(m);
            return;
        }
        Err(_) => {
            row.error = Some("ZIP dañado o no válido".into());
            return;
        }
    };

    for i in 0..archive.len() {
        match archive.by_index_raw(i) {
            Ok(f) => {
                if f.is_dir() {
                    continue;
                }
                row.entries += 1;
                row.uncompressed_bytes += f.size();
                row.encrypted |= f.encrypted();
            }
            Err(e) => {
                row.error = Some(format!("Entrada dañada en el ZIP ({e})"));
                break;
            }
        }
    }
}

/// Abre el archivo destino aplicando la política de conflictos.
/// `None` significa que se omite porque ya existe.
pub(crate) fn open_target(path: &Path, conflict: Conflict) -> io::Result<Option<File>> {
    Ok(open_target_at(path, conflict)?.map(|(f, _)| f))
}

/// Igual que `open_target`, pero informa la ruta realmente creada (puede llevar « (1)» al renombrar).
pub(crate) fn open_target_at(path: &Path, conflict: Conflict) -> io::Result<Option<(File, PathBuf)>> {
    let create_new = |p: &Path| OpenOptions::new().write(true).create_new(true).open(p);
    match conflict {
        Conflict::Overwrite => File::create(path).map(|f| Some((f, path.to_path_buf()))),
        Conflict::Skip => match create_new(path) {
            Ok(f) => Ok(Some((f, path.to_path_buf()))),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => Ok(None),
            Err(e) => Err(e),
        },
        Conflict::Rename => {
            let first = create_new(path);
            let name_taken = matches!(&first, Err(e) if e.kind() == io::ErrorKind::AlreadyExists);
            if !name_taken {
                return first.map(|f| Some((f, path.to_path_buf())));
            }
            let stem = path
                .file_stem()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_default();
            let ext = path
                .extension()
                .map(|e| format!(".{}", e.to_string_lossy()))
                .unwrap_or_default();
            let dir = path.parent().unwrap_or_else(|| Path::new("."));
            for n in 1..10_000u32 {
                let candidate = dir.join(format!("{stem} ({n}){ext}"));
                match create_new(&candidate) {
                    Ok(f) => return Ok(Some((f, candidate))),
                    Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
                    Err(e) => return Err(e),
                }
            }
            Err(io::Error::new(
                io::ErrorKind::AlreadyExists,
                "demasiados archivos con el mismo nombre",
            ))
        }
    }
}

pub(crate) fn copy_cancellable(
    src: &mut impl Read,
    dst: &mut impl Write,
    cancel: &AtomicBool,
) -> Result<(), ExtractError> {
    let mut buf = [0u8; 64 * 1024];
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(ExtractError::Cancelled);
        }
        let n = src.read(&mut buf)?;
        if n == 0 {
            return Ok(());
        }
        dst.write_all(&buf[..n])?;
    }
}

pub fn extract_one(
    zip_path: &Path,
    out_dir: &Path,
    conflict: Conflict,
    password: Option<&str>,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(u64, u64),
) -> Result<Outcome, ExtractError> {
    match formats::detect(zip_path) {
        Some(Format::SevenZ) => sevenz::extract(zip_path, out_dir, conflict, password, cancel, on_progress),
        Some(Format::Rar) => rar::extract(zip_path, out_dir, conflict, password, cancel, on_progress),
        _ => extract_zip(zip_path, out_dir, conflict, password, cancel, on_progress),
    }
}

fn extract_zip(
    zip_path: &Path,
    out_dir: &Path,
    conflict: Conflict,
    password: Option<&str>,
    cancel: &AtomicBool,
    on_progress: &mut dyn FnMut(u64, u64),
) -> Result<Outcome, ExtractError> {
    let file = File::open(zip_path)
        .map_err(|e| ExtractError::Other(format!("No se pudo abrir: {e}")))?;
    let mut archive = ZipArchive::new(file).map_err(zip_error)?;

    // Fase 1: contar archivos y validar la contraseña antes de escribir nada.
    let mut total = 0u64;
    let mut first_encrypted: Option<usize> = None;
    for i in 0..archive.len() {
        let f = archive.by_index_raw(i).map_err(zip_error)?;
        if !f.is_dir() {
            total += 1;
        }
        if f.encrypted() && first_encrypted.is_none() {
            first_encrypted = Some(i);
        }
    }
    if let Some(i) = first_encrypted {
        let pw = password.ok_or(ExtractError::NeedsPassword)?;
        archive.by_index_decrypt(i, pw.as_bytes()).map_err(zip_error)?;
    }

    fs::create_dir_all(out_dir)?;
    let (mut files, mut skipped, mut seen) = (0u64, 0u64, 0u64);
    on_progress(0, total);

    // Fase 2: extraer.
    for i in 0..archive.len() {
        if cancel.load(Ordering::Relaxed) {
            return Err(ExtractError::Cancelled);
        }
        let encrypted = archive.by_index_raw(i).map_err(zip_error)?.encrypted();
        let mut entry = match (encrypted, password) {
            (true, Some(pw)) => archive.by_index_decrypt(i, pw.as_bytes()),
            _ => archive.by_index(i),
        }
        .map_err(zip_error)?;

        // enclosed_name rechaza rutas con ".." o absolutas (zip slip).
        let Some(relative) = entry.enclosed_name() else {
            skipped += 1;
            if !entry.is_dir() {
                seen += 1;
                on_progress(seen, total);
            }
            continue;
        };
        let target: PathBuf = out_dir.join(relative);

        if entry.is_dir() {
            fs::create_dir_all(&target)?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        match open_target(&target, conflict)? {
            Some(f) => {
                let mut writer = BufWriter::new(f);
                copy_cancellable(&mut entry, &mut writer, cancel)?;
                writer.flush()?;
                files += 1;
            }
            None => skipped += 1,
        }
        seen += 1;
        on_progress(seen, total);
    }
    Ok(Outcome { files, skipped })
}

/// Mueve el zip original a `procesados/` junto a él. Devuelve un aviso si falla.
pub fn move_original(zip_path: &Path) -> Result<(), String> {
    let dir = zip_path
        .parent()
        .ok_or("sin carpeta contenedora")?
        .join("procesados");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut target = dir.join(zip_path.file_name().ok_or("sin nombre de archivo")?);
    let mut n = 1;
    while target.exists() {
        let ext = zip_path.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
        target = dir.join(format!("{} ({n}){ext}", zip_stem(zip_path)));
        n += 1;
    }
    fs::rename(zip_path, &target)
        .or_else(|_| fs::copy(zip_path, &target).and_then(|_| fs::remove_file(zip_path)))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::Layout;
    use tempfile::TempDir;
    use zip::write::SimpleFileOptions;
    use zip::{AesMode, ZipWriter};

    fn make_zip(path: &Path, entries: &[(&str, &[u8])], password: Option<&str>) {
        let mut writer = ZipWriter::new(File::create(path).expect("crear zip"));
        let mut options = SimpleFileOptions::default();
        if let Some(pw) = password {
            options = options.with_aes_encryption(AesMode::Aes256, pw);
        }
        for (name, data) in entries {
            writer.start_file(*name, options).expect("start_file");
            writer.write_all(data).expect("write_all");
        }
        writer.finish().expect("finish");
    }

    fn run(
        zip: &Path,
        out: &Path,
        conflict: Conflict,
        password: Option<&str>,
    ) -> Result<Outcome, ExtractError> {
        let cancel = AtomicBool::new(false);
        extract_one(zip, out, conflict, password, &cancel, &mut |_, _| {})
    }

    #[test]
    fn extracts_nested_files() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("a.zip");
        make_zip(&zip, &[("x.txt", b"uno"), ("sub/y.txt", b"dos")], None);
        let out = dir.path().join("out");

        let outcome = run(&zip, &out, Conflict::Rename, None).ok().expect("extraer");
        assert_eq!(outcome.files, 2);
        assert_eq!(fs::read(out.join("sub").join("y.txt")).expect("leer"), b"dos");
    }

    #[test]
    fn zip_slip_entries_are_skipped_and_nothing_escapes() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("evil.zip");
        make_zip(&zip, &[("../evil.txt", b"x"), ("ok.txt", b"y")], None);
        let out = dir.path().join("out");

        let outcome = run(&zip, &out, Conflict::Rename, None).ok().expect("extraer");
        assert_eq!(outcome.files, 1);
        assert_eq!(outcome.skipped, 1);
        assert!(!dir.path().join("evil.txt").exists());
        assert!(out.join("ok.txt").exists());
    }

    #[test]
    fn rename_keeps_both_files() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("a.zip");
        make_zip(&zip, &[("x.txt", b"nuevo")], None);
        let out = dir.path().join("out");
        fs::create_dir_all(&out).expect("mkdir");
        fs::write(out.join("x.txt"), b"viejo").expect("previo");

        run(&zip, &out, Conflict::Rename, None).ok().expect("extraer");
        assert_eq!(fs::read(out.join("x.txt")).expect("leer"), b"viejo");
        assert_eq!(fs::read(out.join("x (1).txt")).expect("leer"), b"nuevo");
    }

    #[test]
    fn skip_leaves_existing_file_and_counts_it() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("a.zip");
        make_zip(&zip, &[("x.txt", b"nuevo")], None);
        let out = dir.path().join("out");
        fs::create_dir_all(&out).expect("mkdir");
        fs::write(out.join("x.txt"), b"viejo").expect("previo");

        let outcome = run(&zip, &out, Conflict::Skip, None).ok().expect("extraer");
        assert_eq!((outcome.files, outcome.skipped), (0, 1));
        assert_eq!(fs::read(out.join("x.txt")).expect("leer"), b"viejo");
    }

    #[test]
    fn overwrite_replaces_existing_file() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("a.zip");
        make_zip(&zip, &[("x.txt", b"nuevo")], None);
        let out = dir.path().join("out");
        fs::create_dir_all(&out).expect("mkdir");
        fs::write(out.join("x.txt"), b"viejo").expect("previo");

        run(&zip, &out, Conflict::Overwrite, None).ok().expect("extraer");
        assert_eq!(fs::read(out.join("x.txt")).expect("leer"), b"nuevo");
    }

    #[test]
    fn encrypted_zip_asks_for_password_then_rejects_wrong_one() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("secreto.zip");
        make_zip(&zip, &[("x.txt", b"dato")], Some("clave"));
        let out = dir.path().join("out");

        assert!(matches!(run(&zip, &out, Conflict::Rename, None), Err(ExtractError::NeedsPassword)));
        assert!(matches!(
            run(&zip, &out, Conflict::Rename, Some("otra")),
            Err(ExtractError::WrongPassword)
        ));
        assert!(!out.exists(), "una contraseña errónea no debe escribir nada");
    }

    #[test]
    fn encrypted_zip_extracts_with_right_password() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("secreto.zip");
        make_zip(&zip, &[("x.txt", b"dato")], Some("clave"));
        let out = dir.path().join("out");

        run(&zip, &out, Conflict::Rename, Some("clave")).ok().expect("extraer");
        assert_eq!(fs::read(out.join("x.txt")).expect("leer"), b"dato");
    }

    #[test]
    fn cancel_flag_stops_extraction() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("a.zip");
        make_zip(&zip, &[("x.txt", b"dato")], None);
        let cancel = AtomicBool::new(true);

        let result = extract_one(&zip, &dir.path().join("out"), Conflict::Rename, None, &cancel, &mut |_, _| {});
        assert!(matches!(result, Err(ExtractError::Cancelled)));
    }

    #[test]
    fn corrupt_file_is_reported_without_panicking() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("roto.zip");
        fs::write(&zip, b"esto no es un zip").expect("escribir");

        assert!(matches!(
            run(&zip, &dir.path().join("out"), Conflict::Rename, None),
            Err(ExtractError::Other(_))
        ));
    }

    #[test]
    fn inspect_reports_size_entries_and_encryption() {
        let dir = TempDir::new().expect("tmp");
        let zip = dir.path().join("p.zip");
        make_zip(&zip, &[("a.txt", b"12345"), ("b.txt", b"123")], Some("k"));
        let cfg = JobConfig {
            destination: "d".into(),
            batch_folder: false,
            batch_name: None,
            layout: Layout::PerZip,
            conflict: Conflict::Rename,
            rules: vec![],
            fallback_folder: String::new(),
            move_originals: false,
        };

        let row = inspect(&zip.to_string_lossy(), &cfg);
        assert_eq!(row.entries, 2);
        assert_eq!(row.uncompressed_bytes, 8);
        assert!(row.encrypted);
        assert!(row.error.is_none());
    }

    #[test]
    fn move_original_never_overwrites_existing_processed_file() {
        let dir = TempDir::new().expect("tmp");
        let first = dir.path().join("a.zip");
        make_zip(&first, &[("x", b"1")], None);
        move_original(&first).expect("mover");
        make_zip(&first, &[("x", b"2")], None);
        move_original(&first).expect("mover otra vez");

        let moved = fs::read_dir(dir.path().join("procesados")).expect("dir").count();
        assert_eq!(moved, 2);
        assert!(!first.exists());
    }
}
