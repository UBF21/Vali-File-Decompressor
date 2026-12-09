//! Migración de datos del identificador anterior de la app (`com.hanser.descompresor-zip`) al actual.
use std::fs;
use std::path::Path;

/// Identificador con el que se instalaron las primeras versiones; su carpeta de datos hermana de la actual.
pub const LEGACY_IDENTIFIER: &str = "com.hanser.descompresor-zip";

/// Copia (nunca mueve) los almacenes que aún no existan en `dir` desde la carpeta de datos anterior.
/// La carpeta original queda intacta. Devuelve cuántos archivos se copiaron.
pub fn migrate(dir: &Path, legacy: &Path, stores: &[&str]) -> usize {
    if !legacy.is_dir() {
        return 0;
    }
    stores
        .iter()
        .filter(|name| {
            let file = format!("{name}.json");
            let (from, to) = (legacy.join(&file), dir.join(&file));
            !to.exists() && from.is_file() && fs::copy(&from, &to).is_ok()
        })
        .count()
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
        assert_eq!(migrate(&new, &old, &STORES), 2);
        assert_eq!(fs::read_to_string(new.join("history.json")).unwrap(), "[1]");
        assert!(!new.join("profiles.json").exists());
        assert!(old.join("history.json").exists(), "el original no se toca");
    }

    #[test]
    fn never_overwrites_data_already_in_the_new_folder() {
        let (_tmp, new, old) = setup();
        fs::write(old.join("settings.json"), "viejo").unwrap();
        fs::write(new.join("settings.json"), "nuevo").unwrap();
        assert_eq!(migrate(&new, &old, &STORES), 0);
        assert_eq!(fs::read_to_string(new.join("settings.json")).unwrap(), "nuevo");
    }

    #[test]
    fn does_nothing_without_a_previous_folder() {
        let (tmp, new, _old) = setup();
        assert_eq!(migrate(&new, &tmp.path().join("no-existe"), &STORES), 0);
    }
}
