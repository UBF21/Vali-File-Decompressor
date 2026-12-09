//! Genera zips de prueba reales para el e2e de la interfaz: `cargo run --example make_fixtures -- <carpeta>`.
use sevenz_rust2::encoder_options::AesEncoderOptions;
use sevenz_rust2::{ArchiveEntry, ArchiveWriter, EncoderMethod};
use std::error::Error;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{AesMode, CompressionMethod, ZipWriter};

type Entries = Vec<(String, Vec<u8>)>;

fn noise(len: usize, seed: u64) -> Vec<u8> {
    let mut x = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
    (0..len)
        .map(|_| {
            x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (x >> 33) as u8
        })
        .collect()
}

fn make(dir: &Path, name: &str, entries: &Entries, password: Option<(AesMode, &str)>, stored: bool) -> Result<(), Box<dyn Error>> {
    let mut w = ZipWriter::new(File::create(dir.join(name))?);
    let mut opts = SimpleFileOptions::default();
    if stored {
        opts = opts.compression_method(CompressionMethod::Stored);
    }
    if let Some((mode, pw)) = password {
        opts = opts.with_aes_encryption(mode, pw);
    }
    for (entry, data) in entries {
        w.start_file(entry.as_str(), opts)?;
        w.write_all(data)?;
    }
    w.finish()?;
    Ok(())
}

/// `password`: Some((clave, ¿cifrar también los nombres?)).
fn make_7z(dir: &Path, name: &str, entries: &Entries, password: Option<(&str, bool)>) -> Result<(), Box<dyn Error>> {
    let mut w = ArchiveWriter::create(dir.join(name))?;
    match password {
        Some((pw, hide_names)) => {
            w.set_content_methods(vec![AesEncoderOptions::new(pw.into()).into(), EncoderMethod::LZMA2.into()]);
            w.set_encrypt_header(hide_names);
        }
        None => w.set_encrypt_header(false),
    }
    for (entry, data) in entries {
        w.push_archive_entry(ArchiveEntry::new_file(entry), Some(data.as_slice()))?;
    }
    w.finish()?;
    Ok(())
}

fn files(prefix: &str, n: usize) -> Entries {
    (0..n).map(|i| (format!("{prefix}/doc_{i:02}.txt"), format!("{prefix} #{i}").into_bytes())).collect()
}

fn main() -> Result<(), Box<dyn Error>> {
    let arg = std::env::args().nth(1).ok_or("uso: make_fixtures <carpeta>")?;
    let dir = Path::new(&arg);
    fs::create_dir_all(dir)?;

    make(dir, "ACME_20261207.zip", &files("acme-dic", 12), None, false)?;
    make(dir, "ACME_20261105.zip", &files("acme-nov", 7), None, false)?;
    make(dir, "GLOBEX_20261201.zip", &files("globex", 9), Some((AesMode::Aes256, "clave123")), false)?;
    make(dir, "factura_diciembre.zip", &files("facturas", 4), None, false)?;
    make(dir, "varios.zip", &files("varios", 3), None, false)?;
    // AES-128 con otra clave, ZipCrypto clásico (generado con bsdtar), un zip vacío y nombres con acentos.
    make(dir, "INITECH_20261115.zip", &files("initech", 6), Some((AesMode::Aes128, "otra789")), false)?;
    fs::write(dir.join("LEGACY_20261110.zip"), include_bytes!("../tests/fixtures/zipcrypto.zip"))?;
    make(dir, "vacio.zip", &Vec::new(), None, false)?;
    let accents: Entries = vec![("niño/acta ñandú.txt".into(), b"acta".to_vec()), ("informe año.txt".into(), b"informe".to_vec()), ("ñ/ü/é.txt".into(), b"x".to_vec())];
    make(dir, "ñandú_20261120.zip", &accents, None, false)?;
    fs::write(dir.join("roto.zip"), b"esto no es un zip")?;
    // 7-Zip: sin clave, con clave (nombres visibles) y con clave y nombres cifrados.
    make_7z(dir, "DATOS_20261201.7z", &files("datos", 4), None)?;
    make_7z(dir, "SIETE_20261202.7z", &files("siete", 5), Some(("clave7z", false)))?;
    make_7z(dir, "OCULTO_20261203.7z", &files("oculto", 3), Some(("oculta7", true)))?;
    // WinRAR: archivos reales de la biblioteca UnRAR (un solo archivo cada uno).
    fs::write(dir.join("PLANO_20261204.rar"), include_bytes!("../tests/fixtures/rar-solid.rar"))?;
    fs::write(dir.join("SECRETO_20261205.rar"), include_bytes!("../tests/fixtures/rar-crypted.rar"))?;
    fs::write(dir.join("ESCONDIDO_20261206.rar"), include_bytes!("../tests/fixtures/rar-comment-hpw-password.rar"))?;
    fs::write(dir.join("corrupto.rar"), b"esto no es un rar")?;
    fs::write(dir.join("corrupto.7z"), b"esto no es un 7z")?;
    // Pesado y sin compresión: da tiempo de sobra para cancelar a mitad de extracción.
    let heavy: Entries = (0..6).map(|i| (format!("pesado/bloque_{i}.bin"), noise(48 * 1024 * 1024, i))).collect();
    make(dir, "PESADO_20261201.zip", &heavy, None, true)?;
    Ok(())
}
