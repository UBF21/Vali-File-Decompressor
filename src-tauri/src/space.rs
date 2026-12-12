//! Espacio libre en disco: se comprueba antes de extraer cada archivo para avisar en vez de fallar a mitad con el
//! disco lleno y media carpeta escrita.
use std::path::Path;

/// Bytes libres para el usuario en el volumen donde irá `dir`. La carpeta aún puede no existir (la crea la
/// extracción), así que se mide en la primera carpeta existente hacia arriba. `None` si el sistema no lo informa.
pub fn free_bytes(dir: &Path) -> Option<u64> {
    let existing = dir.ancestors().find(|p| p.is_dir())?;
    platform::free_bytes(existing)
}

#[cfg(windows)]
mod platform {
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    pub fn free_bytes(dir: &Path) -> Option<u64> {
        let wide: Vec<u16> = dir.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
        let mut available = 0u64;
        // SAFETY: `wide` termina en NUL y vive durante la llamada; los dos punteros de salida opcionales van nulos.
        let ok = unsafe { GetDiskFreeSpaceExW(wide.as_ptr(), &mut available, std::ptr::null_mut(), std::ptr::null_mut()) };
        (ok != 0).then_some(available)
    }
}

#[cfg(not(windows))]
mod platform {
    use std::path::Path;

    /// La aplicación es solo para Windows: en otros sistemas no se comprueba (el resultado es «no se sabe»).
    pub fn free_bytes(_dir: &Path) -> Option<u64> {
        None
    }
}

/// Texto legible de un tamaño («1,5 GB»).
pub fn human(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut value = bytes as f64;
    let mut unit = 0;
    while value >= 1024.0 && unit < UNITS.len() - 1 {
        value /= 1024.0;
        unit += 1;
    }
    if unit == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.1} {}", UNITS[unit]).replace('.', ",")
    }
}

/// `Err` con el aviso para el usuario si lo que se va a escribir no cabe en el espacio libre.
pub fn ensure_fits(needed: u64, free: u64) -> Result<(), String> {
    if needed <= free {
        return Ok(());
    }
    Err(format!(
        "Espacio insuficiente en el disco de destino: hacen falta {} y hay {} libres. Libera espacio o elige otra carpeta y reintenta.",
        human(needed),
        human(free)
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cabe_si_lo_necesario_no_supera_lo_libre() {
        assert!(ensure_fits(100, 100).is_ok());
        assert!(ensure_fits(0, 0).is_ok());
        let e = ensure_fits(101, 100).unwrap_err();
        assert!(e.contains("Espacio insuficiente"), "{e}");
    }

    #[test]
    fn el_aviso_dice_cuanto_hace_falta_y_cuanto_hay() {
        let e = ensure_fits(3 * 1024 * 1024 * 1024, 512 * 1024 * 1024).unwrap_err();
        assert!(e.contains("3,0 GB") && e.contains("512,0 MB"), "{e}");
    }

    #[test]
    fn human_usa_la_unidad_adecuada() {
        assert_eq!(human(0), "0 B");
        assert_eq!(human(1023), "1023 B");
        assert_eq!(human(1536), "1,5 KB");
        assert_eq!(human(1024 * 1024), "1,0 MB");
        assert_eq!(human(3 * 1024u64.pow(4)), "3,0 TB");
        assert!(human(u64::MAX).ends_with(" TB"));
    }

    #[cfg(windows)]
    #[test]
    fn mide_una_carpeta_que_aun_no_existe_en_la_primera_existente() {
        let dir = tempfile::tempdir().unwrap();
        let futura = dir.path().join("lote").join("cliente");
        let libre = free_bytes(&futura).expect("el sistema informa el espacio libre");
        assert!(libre > 0);
        assert!(!futura.exists(), "medir no debe crear la carpeta");
    }

    #[test]
    fn una_ruta_relativa_sin_ancestro_existente_no_se_mide() {
        assert_eq!(free_bytes(Path::new("no-existe-esta-carpeta/sub")), None);
    }
}
