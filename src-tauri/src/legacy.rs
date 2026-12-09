//! Migración de datos del identificador anterior de la app (`com.hanser.descompresor-zip`) al actual.
use std::fs;
use std::path::Path;

/// Identificador con el que se instalaron las primeras versiones; su carpeta de datos hermana de la actual.
pub const LEGACY_IDENTIFIER: &str = "com.hanser.descompresor-zip";

/// Copia (nunca mueve) los almacenes que aún no existan en `dir` desde la carpeta de datos anterior.
/// La carpeta original queda intacta.
#[derive(Debug, Default, PartialEq)]
pub struct Migration {
    /// Cuántos archivos se copiaron.
    pub copied: usize,
    /// Los que no se pudieron copiar, con el motivo.
    pub failed: Vec<String>,
}

/// Copia al nombre final solo cuando la copia está completa: una interrupción no deja un almacén truncado que luego
/// se leería como dañado y que `migrate` ya no volvería a intentar.
fn copy_atomically(from: &Path, to: &Path) -> std::io::Result<()> {
    let tmp = to.with_extension("json.migrating");
    let result = fs::copy(from, &tmp).and_then(|_| fs::rename(&tmp, to));
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

/// Marca que la migración ya se hizo. Sin ella, apartar un almacén dañado (o borrarlo) dejaría su nombre libre y la
/// siguiente carga volvería a copiar encima los datos antiguos, resucitando lo que el usuario descartó.
const MARKER: &str = ".legacy-migrated";

pub fn migrate(dir: &Path, legacy: &Path, stores: &[&str]) -> Migration {
    let mut report = Migration::default();
    if dir.join(MARKER).exists() || !legacy.is_dir() {
        return report;
    }
    for name in stores {
        let file = format!("{name}.json");
        let (from, to) = (legacy.join(&file), dir.join(&file));
        if to.exists() || !from.is_file() {
            continue;
        }
        match copy_atomically(&from, &to) {
            Ok(()) => report.copied += 1,
            Err(e) => report.failed.push(format!("{file}: {e}")),
        }
    }
    // Con algún fallo no se marca: se reintenta en el siguiente arranque.
    if report.failed.is_empty() {
        if let Err(e) = fs::write(dir.join(MARKER), b"") {
            report.failed.push(format!("{MARKER}: {e}"));
        }
    }
    report
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    const STORES: [&str; 3] = ["history", "profiles", "settings"];

    fn setup() -> (TempDir, std::path::PathBuf, std::path::PathBuf) {
        let tmp = TempDir::new().expect("tmp");
        let (new, old) = (tmp.path().join("nuevo"), tmp.path().join("viejo"));
        fs::create_dir_all(&new).unwrap();
        fs::create_dir_all(&old).unwrap();
        (tmp, new, old)
    }

    #[test]
    fn copies_missing_stores_and_leaves_the_original_intact() {
        let (_tmp, new, old) = setup();
        fs::write(old.join("history.json"), "[1]").unwrap();
        fs::write(old.join("settings.json"), "{\"a\":1}").unwrap();
        assert_eq!(migrate(&new, &old, &STORES).copied, 2);
        assert_eq!(fs::read_to_string(new.join("history.json")).unwrap(), "[1]");
        assert!(!new.join("profiles.json").exists());
        assert!(old.join("history.json").exists(), "el original no se toca");
    }

    #[test]
    fn never_overwrites_data_already_in_the_new_folder() {
        let (_tmp, new, old) = setup();
        fs::write(old.join("settings.json"), "viejo").unwrap();
        fs::write(new.join("settings.json"), "nuevo").unwrap();
        assert_eq!(migrate(&new, &old, &STORES).copied, 0);
        assert_eq!(fs::read_to_string(new.join("settings.json")).unwrap(), "nuevo");
    }

    #[test]
    fn runs_only_once_so_discarded_data_is_not_resurrected() {
        let (_tmp, new, old) = setup();
        fs::write(old.join("history.json"), "[1]").unwrap();
        assert_eq!(migrate(&new, &old, &STORES).copied, 1);

        // El usuario descarta el almacén (p. ej. se apartó por dañado): no debe volver a copiarse el antiguo.
        fs::remove_file(new.join("history.json")).unwrap();
        assert_eq!(migrate(&new, &old, &STORES), Migration::default());
        assert!(!new.join("history.json").exists());
    }

    #[test]
    fn a_failed_copy_is_reported_and_retried_next_time() {
        let (_tmp, new, old) = setup();
        fs::write(old.join("settings.json"), "{}").unwrap();
        // Una carpeta ocupa el nombre del temporal: la copia no puede crearse.
        fs::create_dir(new.join("settings.json.migrating")).unwrap();

        let report = migrate(&new, &old, &STORES);
        assert_eq!(report.copied, 0);
        assert_eq!(report.failed.len(), 1, "{:?}", report.failed);
        assert!(!new.join(MARKER).exists(), "con fallos no se da por hecha la migración");
    }

    #[test]
    fn does_nothing_without_a_previous_folder() {
        let (tmp, new, _old) = setup();
        assert_eq!(migrate(&new, &tmp.path().join("no-existe"), &STORES), Migration::default());
    }
}
