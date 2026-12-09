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

/// Límites por archivo comprimido contra las «bombas de compresión»: un archivo diminuto que al abrirse llena el disco
/// o la memoria. Se aplican a lo que declara el archivo (antes de escribir nada) y a lo que realmente se escribe,
/// porque las cabeceras pueden mentir.
pub const MAX_ENTRIES: u64 = 1_000_000;
pub const MAX_TOTAL_BYTES: u64 = 100 << 30;
/// Por debajo de este tamaño no se mira la proporción: los archivos pequeños muy compresibles son normales.
const RATIO_FLOOR_BYTES: u64 = 1 << 30;
const MAX_RATIO: u64 = 1_500;

pub struct Budget {
    /// Tamaño del archivo comprimido, solo si se vigila la proporción de compresión.
    ratio_basis: Option<u64>,
    written: u64,
}

fn bomb(why: &str) -> ExtractError {
    ExtractError::Other(format!("Posible bomba de compresión ({why}): extracción detenida"))
}

impl Budget {
    /// Solo con topes absolutos (bytes y entradas). La proporción de compresión no sirve de señal en 7z ni en RAR:
    /// LZMA y RAR superan con creces 1500:1 en datos legítimos, como imágenes de disco casi vacías.
    pub fn absolute() -> Self {
        Budget { ratio_basis: None, written: 0 }
    }

    /// Además de los topes absolutos, vigila la proporción. En ZIP sí es una señal fiable: un flujo deflate no supera
    /// ~1032:1, así que más que eso solo se alcanza con entradas que se solapan (bombas tipo «kaboom»). Si no se puede
    /// leer el tamaño, se renuncia solo a la proporción; los topes absolutos siguen aplicando.
    pub fn for_zip(path: &Path) -> Self {
        Budget { ratio_basis: fs::metadata(path).ok().map(|m| m.len().max(1)), written: 0 }
    }

    /// Comprueba las cifras declaradas por el archivo: número de entradas y bytes totales sin comprimir.
    pub fn check(&self, entries: u64, bytes: u64) -> Result<(), ExtractError> {
        if entries > MAX_ENTRIES {
            return Err(bomb("demasiadas entradas"));
        }
        if bytes > MAX_TOTAL_BYTES {
            return Err(bomb("el contenido supera los 100 GiB"));
        }
        if let Some(archive_bytes) = self.ratio_basis {
            if bytes > RATIO_FLOOR_BYTES && bytes / archive_bytes > MAX_RATIO {
                return Err(bomb("proporción de compresión desmesurada"));
            }
        }
        Ok(())
    }

    /// Anota bytes realmente escritos y corta al pasar el límite.
    pub fn add(&mut self, bytes: u64) -> Result<(), ExtractError> {
        self.written = self.written.saturating_add(bytes);
        self.check(0, self.written)
    }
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
                row.uncompressed_bytes = row.uncompressed_bytes.saturating_add(f.size());
                row.encrypted |= f.encrypted();
            }
            Err(e) => {
                row.error = Some(format!("Entrada dañada en el ZIP ({e})"));
                break;
            }
        }
    }
}

/// Abre el archivo destino aplicando la política de conflictos e informa la ruta realmente creada (puede llevar
/// « (1)» al renombrar). `None` significa que se omite porque ya existe. «Reemplazar» no pasa por aquí: lo gestiona
/// [`stage`], que no toca el archivo existente hasta que la copia termina bien.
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

/// Copia con cancelación y con tope de bytes. Un fallo al leer el archivo comprimido (datos dañados, CRC) se distingue
/// de un fallo al escribir en el disco.
pub(crate) fn copy_cancellable(
    src: &mut impl Read,
    dst: &mut impl Write,
    budget: &mut Budget,
    cancel: &AtomicBool,
) -> Result<(), ExtractError> {
    let mut buf = [0u8; 64 * 1024];
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(ExtractError::Cancelled);
        }
        let n = src
            .read(&mut buf)
            .map_err(|e| ExtractError::Other(format!("Error de lectura del archivo comprimido: {e}")))?;
        if n == 0 {
            return Ok(());
        }
        budget.add(n as u64)?;
        dst.write_all(&buf[..n])?;
    }
}

/// Archivo que se está escribiendo. Con «Reemplazar» se escribe en un temporal del mismo directorio y solo al terminar
/// bien se pone en lugar del existente: un fallo o una cancelación a mitad no destruyen el archivo del usuario. Con las
/// demás políticas el archivo se crea nuevo, así que descartarlo no pierde nada ajeno.
pub(crate) struct Staged {
    path: PathBuf,
    target: PathBuf,
}

impl Staged {
    /// Ruta donde hay que escribir (el temporal, si se reemplaza).
    pub(crate) fn path(&self) -> &Path {
        &self.path
    }

    /// Da por buena la escritura. El archivo debe estar ya cerrado: Windows no renombra archivos abiertos.
    pub(crate) fn commit(self) -> io::Result<()> {
        if self.path == self.target {
            return Ok(());
        }
        fs::rename(&self.path, &self.target).inspect_err(|_| {
            // El error del renombrado es el que importa; no se pisa con el de un borrado fallido.
            let _ = fs::remove_file(&self.path);
        })
    }

    /// Descarta lo escrito. El archivo debe estar ya cerrado. Si no se puede borrar, el error que motiva el descarte
    /// ya describe el problema, así que no se pisa con otro.
    pub(crate) fn abort(self) {
        let _ = fs::remove_file(&self.path);
    }
}

/// Reserva el archivo de destino según la política de conflictos. `None` significa que se omite porque ya existe.
pub(crate) fn stage(target: &Path, conflict: Conflict) -> io::Result<Option<(File, Staged)>> {
    if !matches!(conflict, Conflict::Overwrite) {
        return Ok(open_target_at(target, conflict)?
            .map(|(file, created)| (file, Staged { path: created.clone(), target: created })));
    }
    let dir = target.parent().unwrap_or_else(|| Path::new("."));
    let name = target.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    for n in 0..10_000u32 {
        let tmp = dir.join(format!(".{name}.vali-part{n}"));
        match OpenOptions::new().write(true).create_new(true).open(&tmp) {
            Ok(file) => return Ok(Some((file, Staged { path: tmp, target: target.to_path_buf() }))),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(io::Error::new(io::ErrorKind::AlreadyExists, "no se pudo reservar un archivo temporal"))
}

/// Escribe una entrada en `target` según la política de conflictos. Devuelve `false` si se omitió. Si la copia falla o
/// se cancela, descarta lo escrito: ni queda contenido truncado que un reintento tomaría por válido, ni se pierde el
/// archivo que había antes con «Reemplazar».
pub(crate) fn write_entry(
    target: &Path,
    conflict: Conflict,
    src: &mut impl Read,
    budget: &mut Budget,
    cancel: &AtomicBool,
) -> Result<bool, ExtractError> {
    let Some((file, staged)) = stage(target, conflict)? else {
        return Ok(false);
    };
    let mut writer = BufWriter::new(file);
    let result = copy_cancellable(src, &mut writer, budget, cancel)
        .and_then(|()| writer.flush().map_err(ExtractError::from));
    drop(writer);
    match result {
        Ok(()) => staged.commit().map(|()| true).map_err(ExtractError::from),
        Err(e) => {
            staged.abort();
            Err(e)
        }
    }
}

/// Lee entera una entrada cifrada: con ZipCrypto la cabecera solo verifica 1 byte, así que una clave incorrecta se
/// descubre al descomprimir o al comprobar el CRC. Datos inválidos ⇒ contraseña incorrecta, antes de escribir nada.
fn verify_decrypts(entry: &mut impl Read, budget: &mut Budget, cancel: &AtomicBool) -> Result<(), ExtractError> {
    let mut buf = [0u8; 64 * 1024];
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err(ExtractError::Cancelled);
        }
        match entry.read(&mut buf) {
            Ok(0) => return Ok(()),
            Ok(n) => budget.add(n as u64)?,
            Err(e) if e.kind() == io::ErrorKind::InvalidData => return Err(ExtractError::WrongPassword),
            Err(e) => return Err(ExtractError::Other(format!("Error de lectura del archivo comprimido: {e}"))),
        }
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
    let mut budget = Budget::for_zip(zip_path);
    let mut total = 0u64;
    let mut declared = 0u64;
    let mut first_encrypted: Option<usize> = None;
    for i in 0..archive.len() {
        let f = archive.by_index_raw(i).map_err(zip_error)?;
        if !f.is_dir() {
            total += 1;
            declared = declared.saturating_add(f.size());
        }
        if f.encrypted() && first_encrypted.is_none() {
            first_encrypted = Some(i);
        }
    }
    budget.check(archive.len() as u64, declared)?;
    if let Some(i) = first_encrypted {
        let key = password.ok_or(ExtractError::NeedsPassword)?;
        let mut entry = archive.by_index_decrypt(i, key.as_bytes()).map_err(zip_error)?;
        verify_decrypts(&mut entry, &mut Budget::for_zip(zip_path), cancel)?;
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
        if write_entry(&target, conflict, &mut entry, &mut budget, cancel)? {
            files += 1;
        } else {
            skipped += 1;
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

    /// Fuente que entrega unos bytes y luego falla, como un archivo comprimido dañado a medias.
    struct Truncated(usize);

    impl Read for Truncated {
        fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
            if self.0 == 0 {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "CRC inválido"));
            }
            let n = self.0.min(buf.len());
            buf[..n].fill(b'x');
            self.0 -= n;
            Ok(n)
        }
    }

    fn budget_for(dir: &Path, archive_len: usize) -> Budget {
        let archive = dir.join("a.bin");
        fs::write(&archive, vec![0u8; archive_len]).expect("archivo");
        Budget::for_zip(&archive)
    }

    #[test]
    fn budget_rejects_too_many_entries_or_bytes() {
        let dir = TempDir::new().expect("tmp");
        let budget = budget_for(dir.path(), 1_000_000);
        assert!(budget.check(MAX_ENTRIES, 10).is_ok());
        assert!(budget.check(MAX_ENTRIES + 1, 10).is_err());
        assert!(budget.check(1, MAX_TOTAL_BYTES + 1).is_err());
    }

    #[test]
    fn budget_flags_absurd_ratio_only_beyond_the_floor() {
        let dir = TempDir::new().expect("tmp");
        let budget = budget_for(dir.path(), 1_000);
        // Muy comprimible pero pequeño: normal (p. ej. 50 MB de ceros en 1 KB).
        assert!(budget.check(1, 50 << 20).is_ok());
        // Más de 1 GiB desde 1 KB: bomba.
        assert!(budget.check(1, 2 << 30).is_err());
        // Mismo tamaño desde un archivo grande y razonable: no es bomba.
        let big = budget_for(dir.path(), 5 << 20);
        assert!(big.check(1, 2 << 30).is_ok());
    }

    #[test]
    fn budget_without_a_ratio_basis_only_applies_the_absolute_caps() {
        let budget = Budget::absolute();
        // 7z/RAR legítimos pueden comprimir muchísimo: sin referencia de tamaño no hay proporción que vigilar.
        assert!(budget.check(1, 90 << 30).is_ok());
        assert!(budget.check(1, MAX_TOTAL_BYTES + 1).is_err());
        assert!(budget.check(MAX_ENTRIES + 1, 1).is_err());
    }

    #[test]
    fn budget_counts_what_is_really_written_not_what_is_declared() {
        let dir = TempDir::new().expect("tmp");
        let mut budget = budget_for(dir.path(), 1_000);
        assert!(budget.add(1 << 20).is_ok());
        assert!(budget.add(2 << 30).is_err(), "los bytes reales pasan el límite aunque la cabecera diga poco");
    }

    #[test]
    fn budget_does_not_overflow_on_hostile_sizes() {
        let dir = TempDir::new().expect("tmp");
        let mut budget = budget_for(dir.path(), 1_000);
        assert!(budget.add(u64::MAX).is_err());
        assert!(budget.add(u64::MAX).is_err());
    }

    #[test]
    fn a_failed_copy_leaves_no_partial_file() {
        let dir = TempDir::new().expect("tmp");
        let target = dir.path().join("a.txt");
        let mut budget = budget_for(dir.path(), 1_000);
        let cancel = AtomicBool::new(false);

        let result = write_entry(&target, Conflict::Rename, &mut Truncated(100), &mut budget, &cancel);
        assert!(matches!(result, Err(ExtractError::Other(m)) if m.contains("Error de lectura")));
        assert!(!target.exists(), "no debe quedar el archivo truncado");
    }

    #[test]
    fn a_cancelled_copy_leaves_no_partial_file() {
        let dir = TempDir::new().expect("tmp");
        let target = dir.path().join("a.txt");
        let mut budget = budget_for(dir.path(), 1_000);
        let cancel = AtomicBool::new(true);

        let result = write_entry(&target, Conflict::Rename, &mut Truncated(100), &mut budget, &cancel);
        assert!(matches!(result, Err(ExtractError::Cancelled)));
        assert!(!target.exists());
    }

    fn leftover_temps(dir: &Path) -> usize {
        fs::read_dir(dir)
            .expect("dir")
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains("vali-part"))
            .count()
    }

    #[test]
    fn a_failed_overwrite_keeps_the_users_existing_file() {
        let dir = TempDir::new().expect("tmp");
        let target = dir.path().join("a.txt");
        fs::write(&target, b"original").expect("previo");
        let mut budget = budget_for(dir.path(), 1_000);
        let cancel = AtomicBool::new(false);

        let result = write_entry(&target, Conflict::Overwrite, &mut Truncated(100), &mut budget, &cancel);
        assert!(result.is_err());
        assert_eq!(fs::read(&target).expect("leer"), b"original", "el archivo previo no se toca");
        assert_eq!(leftover_temps(dir.path()), 0, "no queda el temporal");
    }

    #[test]
    fn a_cancelled_overwrite_keeps_the_users_existing_file() {
        let dir = TempDir::new().expect("tmp");
        let target = dir.path().join("a.txt");
        fs::write(&target, b"original").expect("previo");
        let mut budget = budget_for(dir.path(), 1_000);

        let result = write_entry(&target, Conflict::Overwrite, &mut Truncated(100), &mut budget, &AtomicBool::new(true));
        assert!(matches!(result, Err(ExtractError::Cancelled)));
        assert_eq!(fs::read(&target).expect("leer"), b"original");
        assert_eq!(leftover_temps(dir.path()), 0);
    }

    #[test]
    fn a_successful_overwrite_replaces_the_file_and_leaves_no_temp() {
        let dir = TempDir::new().expect("tmp");
        let target = dir.path().join("a.txt");
        fs::write(&target, b"original").expect("previo");
        let mut budget = budget_for(dir.path(), 1_000);

        let src = &mut io::Cursor::new(b"nuevo".to_vec());
        let done = write_entry(&target, Conflict::Overwrite, src, &mut budget, &AtomicBool::new(false));
        assert!(matches!(done, Ok(true)));
        assert_eq!(fs::read(&target).expect("leer"), b"nuevo");
        assert_eq!(leftover_temps(dir.path()), 0);
    }

    #[test]
    fn a_retry_after_a_failure_does_not_create_numbered_duplicates() {
        let dir = TempDir::new().expect("tmp");
        let target = dir.path().join("a.txt");
        let cancel = AtomicBool::new(false);
        let mut budget = budget_for(dir.path(), 1_000);
        let _ = write_entry(&target, Conflict::Rename, &mut Truncated(10), &mut budget, &cancel);

        let mut again = budget_for(dir.path(), 1_000);
        let done = write_entry(&target, Conflict::Rename, &mut io::Cursor::new(b"ok".to_vec()), &mut again, &cancel);
        assert!(matches!(done, Ok(true)));
        assert_eq!(fs::read(&target).expect("leer"), b"ok");
        assert!(!dir.path().join("a (1).txt").exists());
    }
}
