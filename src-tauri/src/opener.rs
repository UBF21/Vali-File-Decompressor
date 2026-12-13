//! Abrir la carpeta de un lote en el explorador del sistema.
//!
//! Solo se hace desde Rust, con `tauri-plugin-opener` y sin permisos `opener:*` para la interfaz: la ruta que llega
//! de la ventana se valida aquí antes de pasarla al sistema, y un script comprometido no puede abrir lo que quiera.

use std::fs;
use std::path::{Path, PathBuf};

const MISSING: &str = "La carpeta ya no existe";
const NOT_LOCAL: &str = "Solo se pueden abrir carpetas del equipo, no rutas de red ni direcciones";

/// La carpeta que se puede abrir, ya canónica: una ruta absoluta, local y existente.
///
/// Se rechazan las rutas de red (`\\servidor\…`, `//…`) y las direcciones (`algo://…`): el sistema las resolvería
/// contactando con otro equipo o abriendo otro programa. Un archivo tampoco vale, porque el sistema lo ejecutaría.
/// La ruta se canoniza (resuelve `..` y enlaces) y se le quita el prefijo `\\?\` que añade Windows.
pub fn local_folder(path: &str) -> Result<PathBuf, String> {
    let path = path.trim();
    if path.starts_with(r"\\") || path.starts_with("//") || path.contains("://") {
        return Err(NOT_LOCAL.into());
    }
    let folder = Path::new(path);
    if !folder.is_absolute() || !folder.is_dir() {
        return Err(MISSING.into());
    }
    let canonical = fs::canonicalize(folder).map_err(|_| MISSING.to_string())?;
    let text = canonical.to_string_lossy();
    if text.starts_with(r"\\?\UNC\") {
        return Err(NOT_LOCAL.into());
    }
    Ok(PathBuf::from(text.strip_prefix(r"\\?\").unwrap_or(&text)))
}

/// Lo que se le pide al sistema.
#[derive(Clone, Copy)]
pub enum Action {
    Open,
}

impl Action {
    fn name(self) -> &'static str {
        match self {
            Action::Open => "open",
        }
    }
}

/// Ejecuta `real` para abrir la ruta. En las compilaciones de depuración, si existe la variable
/// `VALI_FILE_DECOMPRESSOR_OPENER_LOG`, solo anota `acción<TAB>ruta` en ese archivo y no abre nada: así las pruebas
/// comprueban qué se habría abierto sin lanzar el explorador. En release esa rama no existe.
pub fn launch_opener(action: Action, path: &Path, real: impl FnOnce() -> Result<(), String>) -> Result<(), String> {
    #[cfg(debug_assertions)]
    if let Some(log) = std::env::var_os("VALI_FILE_DECOMPRESSOR_OPENER_LOG") {
        use std::io::Write;
        let mut file = fs::OpenOptions::new().create(true).append(true).open(log).map_err(|e| e.to_string())?;
        return writeln!(file, "{}\t{}", action.name(), path.display()).map_err(|e| e.to_string());
    }
    let _ = action;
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
        for malo in [text(&archivo), text(&dir.path().join("no-existe")), "relativa/carpeta".into(), "-opcion".into(), String::new(), "   ".into()] {
            assert_eq!(local_folder(&malo).unwrap_err(), MISSING, "{malo:?}");
        }
    }
}
