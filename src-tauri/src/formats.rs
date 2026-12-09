//! Formatos de archivo comprimido que la aplicación sabe abrir y cómo reconocerlos.
use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Format {
    Zip,
    SevenZ,
    Rar,
}

/// Extensiones que se buscan al expandir carpetas y que ofrece el selector de archivos.
pub const EXTENSIONS: [&str; 3] = ["zip", "7z", "rar"];

fn by_extension(path: &Path) -> Option<Format> {
    let ext = path.extension()?.to_string_lossy().to_ascii_lowercase();
    match ext.as_str() {
        "zip" => Some(Format::Zip),
        "7z" => Some(Format::SevenZ),
        "rar" => Some(Format::Rar),
        _ => None,
    }
}

fn by_signature(path: &Path) -> Option<Format> {
    let mut head = [0u8; 8];
    let n = File::open(path).ok()?.read(&mut head).ok()?;
    let head = &head[..n];
    if head.starts_with(b"PK\x03\x04") || head.starts_with(b"PK\x05\x06") || head.starts_with(b"PK\x07\x08") {
        Some(Format::Zip)
    } else if head.starts_with(&[0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C]) {
        Some(Format::SevenZ)
    } else if head.starts_with(b"Rar!\x1A\x07") {
        Some(Format::Rar)
    } else {
        None
    }
}

/// Reconoce el formato por su firma interna (un `.zip` mal nombrado se abre igual) y, si no la
/// reconoce, por la extensión: así un archivo dañado se reporta con el formato que dice ser.
pub fn detect(path: &Path) -> Option<Format> {
    by_signature(path).or_else(|| by_extension(path))
}

/// ¿Parece, por su nombre, un archivo comprimido soportado? No abre el archivo (sirve para escanear carpetas).
pub fn has_supported_extension(path: &Path) -> bool {
    by_extension(path).is_some()
}

pub fn label(format: Format) -> &'static str {
    match format {
        Format::Zip => "ZIP",
        Format::SevenZ => "7z",
        Format::Rar => "RAR",
    }
}

/// Convierte el nombre de una entrada en una ruta relativa segura. Rechaza rutas absolutas, `..`
/// y letras de unidad: ningún archivo puede salir de la carpeta de destino.
pub fn safe_relative(name: &str) -> Option<PathBuf> {
    let normalized = name.replace('\\', "/");
    let mut out = PathBuf::new();
    for part in Path::new(&normalized).components() {
        match part {
            Component::Normal(p) => out.push(p),
            Component::CurDir => {}
            _ => return None,
        }
    }
    (!out.as_os_str().is_empty()).then_some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_relative_accepts_plain_and_nested_paths() {
        assert_eq!(safe_relative("a.txt"), Some(PathBuf::from("a.txt")));
        assert_eq!(safe_relative("dir/sub\\b.txt"), Some(PathBuf::from("dir").join("sub").join("b.txt")));
        assert_eq!(safe_relative("./x.txt"), Some(PathBuf::from("x.txt")));
    }

    #[test]
    fn safe_relative_rejects_escapes() {
        for bad in ["../x", "a/../../x", "/etc/passwd", "C:\\Windows\\x", "\\\\srv\\share\\x", "..", ""] {
            assert_eq!(safe_relative(bad), None, "{bad}");
        }
    }

    #[test]
    fn extension_is_case_insensitive() {
        assert_eq!(by_extension(Path::new("A.RAR")), Some(Format::Rar));
        assert_eq!(by_extension(Path::new("a.7Z")), Some(Format::SevenZ));
        assert_eq!(by_extension(Path::new("a.txt")), None);
        assert!(has_supported_extension(Path::new("x.Zip")));
    }
}
