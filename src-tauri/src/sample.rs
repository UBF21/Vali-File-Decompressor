//! Zips de práctica para la bienvenida: tres archivos pequeños y reales (uno cifrado) que permiten
//! recorrer el flujo completo sin tocar los datos del usuario.
use serde::Serialize;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{AesMode, ZipWriter};

/// Contraseña del zip cifrado de práctica; se muestra al usuario en pantalla.
pub const PASSWORD: &str = "ejemplo123";
pub const FOLDER: &str = "DescompresorZip-ejemplo";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SampleSet {
    pub paths: Vec<String>,
    pub password: String,
    /// Nombre del zip que pedirá contraseña.
    pub encrypted: String,
    /// Carpeta de salida sugerida cuando el usuario aún no eligió destino.
    pub destination: String,
}

type Entries = Vec<(String, String)>;

fn doc(folder: &str, kind: &str, n: usize, client: &str) -> (String, String) {
    (format!("{folder}/{kind}_{n:02}.txt"), format!("{client} · {kind} #{n}\nArchivo de práctica de Vali-File-Decompressor.\n"))
}

fn docs(folder: &str, kind: &str, count: usize, client: &str) -> Entries {
    (1..=count).map(|n| doc(folder, kind, n, client)).collect()
}

fn write_zip(dir: &Path, name: &str, entries: &Entries, password: Option<&str>) -> Result<String, String> {
    let path = dir.join(name);
    let file = File::create(&path).map_err(|e| format!("No se pudo crear {name}: {e}"))?;
    let mut writer = ZipWriter::new(file);
    let mut options = SimpleFileOptions::default();
    if let Some(pw) = password {
        options = options.with_aes_encryption(AesMode::Aes256, pw);
    }
    for (entry, text) in entries {
        writer.start_file(entry.as_str(), options).map_err(|e| e.to_string())?;
        writer.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
    }
    writer.finish().map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/// Crea (o recrea) los tres zips de práctica dentro de `dir`.
pub fn create(dir: &Path) -> Result<SampleSet, String> {
    fs::create_dir_all(dir).map_err(|e| format!("No se pudo preparar la carpeta de práctica: {e}"))?;
    let mut acme = docs("Contratos", "contrato", 2, "ACME");
    acme.extend(docs("Reportes", "ventas", 3, "ACME"));
    let globex = docs("Pedidos", "pedido", 4, "GLOBEX");
    let facturas = docs("Facturas", "factura", 3, "Diciembre");

    let encrypted = "GLOBEX_20261201.zip";
    let paths = vec![
        write_zip(dir, "ACME_20261207.zip", &acme, None)?,
        write_zip(dir, encrypted, &globex, Some(PASSWORD))?,
        write_zip(dir, "factura_diciembre.zip", &facturas, None)?,
    ];
    let destination = dir.join("salida").to_string_lossy().into_owned();
    Ok(SampleSet { paths, password: PASSWORD.into(), encrypted: encrypted.into(), destination })
}
