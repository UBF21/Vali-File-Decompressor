//! Abrir la carpeta de un lote en el explorador del sistema.
//!
//! Solo se hace desde Rust, con `tauri-plugin-opener` y sin permisos `opener:*` para la interfaz: la ruta que llega
//! de la ventana se valida aquí antes de pasarla al sistema, y un script comprometido no puede abrir lo que quiera.

use std::fs;
use std::path::{Component, Path, PathBuf, Prefix};

const MISSING: &str = "La carpeta ya no existe";
const NOT_ABSOLUTE: &str = "La ruta de la carpeta no es válida: debe ser absoluta";
const NOT_A_FOLDER: &str = "La ruta ya no es una carpeta";
const NOT_LOCAL: &str = "Solo se pueden abrir carpetas del equipo, no rutas de red ni direcciones";
const UNSUPPORTED: &str = "No se puede abrir esa carpeta desde la aplicación";

/// La carpeta que se puede abrir, ya canónica: una ruta absoluta, local y existente.
///
/// Se rechazan las rutas de red (`\\servidor\…`, `//…`) y las direcciones (`algo://…`): el sistema las resolvería
/// contactando con otro equipo o abriendo otro programa. Un archivo tampoco vale, porque el sistema lo ejecutaría.
/// La ruta se canoniza (resuelve `..` y enlaces) y se le quita el prefijo `\\?\` que añade Windows.
///
/// Límite: una unidad de red asignada (`Z:\`) pasa la comprobación textual y solo se detecta al canonizar, así que
/// antes se consulta la red; por eso el comando corre en un hilo aparte. Si esa unidad no responde, el hilo espera.
pub fn local_folder(path: &str) -> Result<PathBuf, String> {
    let path = path.trim();
    if path.starts_with(r"\\") || path.starts_with("//") || path.contains("://") {
        return Err(NOT_LOCAL.into());
    }
    let folder = Path::new(path);
    // Estructural y antes de tocar el disco: Windows toma `/` y `\` por separadores equivalentes, así que `/\srv\x`
    // también es una ruta de red, y comprobarla con `is_dir` ya contactaría con el servidor.
    if let Some(Component::Prefix(prefix)) = folder.components().next() {
        if !matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)) {
            return Err(NOT_LOCAL.into());
        }
    }
    if !folder.is_absolute() {
        return Err(NOT_ABSOLUTE.into());
    }
    ensure_dir(folder)?;
    let canonical = fs::canonicalize(folder).map_err(|e| access_error(&e))?;
    // Otra vez ya canonizada: entre las dos llamadas la ruta pudo cambiar.
    ensure_dir(&canonical)?;
    // Sin conversión con pérdida: un nombre que no es Unicode válido cambiaría de significado.
    let text = canonical.to_str().ok_or_else(|| UNSUPPORTED.to_string())?;
    if text.starts_with(r"\\?\UNC\") {
        return Err(NOT_LOCAL.into());
    }
    match text.strip_prefix(r"\\?\") {
        // Solo se quita el prefijo si queda `X:\…`; otras formas (`Volume{…}`, `GLOBALROOT`) no son rutas normales.
        Some(rest) if is_drive_path(rest) => Ok(PathBuf::from(rest)),
        Some(_) => Err(UNSUPPORTED.into()),
        None => Ok(canonical),
    }
}

/// Comprueba que la ruta es una carpeta. También se usa justo antes de abrir, para reducir el margen en que pudo cambiar.
pub fn ensure_dir(folder: &Path) -> Result<(), String> {
    match fs::metadata(folder) {
        Ok(meta) if meta.is_dir() => Ok(()),
        Ok(_) => Err(NOT_A_FOLDER.into()),
        Err(e) => Err(access_error(&e)),
    }
}

/// Que no exista es «ya no existe»; cualquier otra causa (permisos, disco caído…) se dice tal cual.
fn access_error(e: &std::io::Error) -> String {
    if e.kind() == std::io::ErrorKind::NotFound {
        MISSING.into()
    } else {
        format!("No se pudo acceder a la carpeta: {e}")
    }
}

fn is_drive_path(path: &str) -> bool {
    let b = path.as_bytes();
    b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && b[2] == b'\\'
}

/// Lo que se le pide al sistema.
#[derive(Clone, Copy, Debug)]
pub enum Action {
    Open,
}

impl Action {
    #[cfg(debug_assertions)]
    fn name(self) -> &'static str {
        match self {
            Action::Open => "open",
        }
    }
}

/// Ejecuta `real` para abrir la ruta. En las compilaciones de depuración, si existe la variable
/// `VALI_FILE_DECOMPRESSOR_OPENER_LOG`, solo anota `acción<TAB>ruta` en ese archivo y no abre nada: así las pruebas
/// comprueban qué se habría abierto sin lanzar el explorador. En release esa rama no existe.
pub fn launch_opener(_action: Action, path: &Path, real: impl FnOnce() -> Result<(), String>) -> Result<(), String> {
    #[cfg(debug_assertions)]
    if let Some(log) = std::env::var_os("VALI_FILE_DECOMPRESSOR_OPENER_LOG").filter(|v| !v.is_empty()) {
        use std::io::Write;
        eprintln!("VALI_FILE_DECOMPRESSOR_OPENER_LOG activo: no se abre nada, solo se anota en {log:?}");
        let mut file = fs::OpenOptions::new().create(true).append(true).open(&log).map_err(|e| format!("no se pudo abrir el registro {log:?}: {e}"))?;
        return writeln!(file, "{}\t{}", _action.name(), path.display()).map_err(|e| format!("no se pudo escribir en el registro {log:?}: {e}"));
    }
    #[cfg(not(debug_assertions))]
    let _ = path;
    real()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(p: &Path) -> String {
        p.to_string_lossy().into_owned()
    }

    #[test]
    fn acepta_una_carpeta_local_y_la_devuelve_sin_prefijo_verbatim() {
        let dir = tempfile::tempdir().unwrap();
        let abierta = local_folder(&text(dir.path())).unwrap();
        assert!(abierta.is_dir());
        assert!(!text(&abierta).starts_with(r"\\?\"), "{abierta:?}");
        assert_eq!(abierta, local_folder(&format!("  {}  ", text(dir.path()))).unwrap(), "recorta los espacios");
    }

    #[test]
    fn canoniza_los_puntos_y_los_enlaces() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("sub")).unwrap();
        let rodeo = dir.path().join("sub").join("..");
        assert_eq!(local_folder(&text(&rodeo)).unwrap(), local_folder(&text(dir.path())).unwrap());
    }

    #[test]
    fn rechaza_rutas_de_red_y_direcciones() {
        for malo in [
            r"\\servidor\recurso",
            r"\\?\UNC\servidor\recurso",
            r"\\?\C:\Windows",
            r"\\.\C:\",
            r"/\srv\x",
            r"\/srv\x",
            "//servidor/recurso",
            "https://ejemplo.com",
            "file:///C:/Windows",
            r"C:\Windows\..\x://y",
        ] {
            assert_eq!(local_folder(malo).unwrap_err(), NOT_LOCAL, "{malo:?}");
        }
    }

    #[test]
    fn rechaza_lo_que_no_es_una_carpeta_existente() {
        let dir = tempfile::tempdir().unwrap();
        let archivo = dir.path().join("a.txt");
        fs::write(&archivo, b"x").unwrap();
        assert_eq!(local_folder(&text(&archivo)).unwrap_err(), NOT_A_FOLDER, "un archivo no es una carpeta");
        assert_eq!(local_folder(&text(&dir.path().join("no-existe"))).unwrap_err(), MISSING);
        for malo in ["relativa/carpeta", "-opcion", "", "   "] {
            assert_eq!(local_folder(malo).unwrap_err(), NOT_ABSOLUTE, "{malo:?}");
        }
    }

    #[test]
    fn ensure_dir_distingue_carpeta_archivo_y_ausente() {
        let dir = tempfile::tempdir().unwrap();
        let archivo = dir.path().join("a.txt");
        fs::write(&archivo, b"x").unwrap();
        assert!(ensure_dir(dir.path()).is_ok());
        assert_eq!(ensure_dir(&archivo).unwrap_err(), NOT_A_FOLDER);
        assert_eq!(ensure_dir(&dir.path().join("no-existe")).unwrap_err(), MISSING);
    }

    #[test]
    fn solo_se_quita_el_prefijo_verbatim_de_las_rutas_con_unidad() {
        assert!(is_drive_path(r"C:\Users"));
        for no in [r"Volume{1234}\x", r"GLOBALROOT\Device", r"C:", "", r"\\srv\x"] {
            assert!(!is_drive_path(no), "{no:?}");
        }
    }
}
