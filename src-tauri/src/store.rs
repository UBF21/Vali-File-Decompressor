//! Almacenes JSON de la aplicación (historial, perfiles, ajustes), sin depender de Tauri para poder probarlos.
use serde::Serialize;
use serde_json::Value;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

/// Lo que devuelve la carga: los datos y, si hubo que apartar un archivo dañado, el aviso para el usuario.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Loaded {
    pub data: Value,
    pub notice: Option<String>,
}

fn file_of(dir: &Path, name: &str) -> std::path::PathBuf {
    dir.join(format!("{name}.json"))
}

/// Lee un almacén. Un archivo que no se puede interpretar **no se sobrescribe**: se aparta como
/// `<nombre>.corrupt-<fecha>.json` y se avisa, para que el usuario pueda recuperarlo. Un error de lectura del disco
/// se devuelve como error: así nada vuelve a guardar encima de datos que quizá estén sanos.
pub fn load(dir: &Path, name: &str) -> Result<Loaded, String> {
    let path = file_of(dir, name);
    if !path.exists() {
        return Ok(Loaded { data: Value::Null, notice: None });
    }
    let text = fs::read_to_string(&path).map_err(|e| format!("No se pudo leer {name}.json: {e}"))?;
    match serde_json::from_str(&text) {
        Ok(data) => Ok(Loaded { data, notice: None }),
        Err(parse_error) => {
            let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            // Con la misma fecha ya apartada, no se pisa esa copia (en Windows el renombrado sobrescribiría).
            let aside = (0u32..)
                .map(|n| match n {
                    0 => dir.join(format!("{name}.corrupt-{stamp}.json")),
                    n => dir.join(format!("{name}.corrupt-{stamp}-{n}.json")),
                })
                .find(|candidate| !candidate.exists())
                .unwrap_or_else(|| dir.join(format!("{name}.corrupt-{stamp}.json")));
            fs::rename(&path, &aside).map_err(|e| {
                format!("{name}.json está dañado ({parse_error}) y no se pudo apartar para conservarlo: {e}")
            })?;
            Ok(Loaded {
                data: Value::Null,
                notice: Some(format!(
                    "{name}.json estaba dañado ({parse_error}). Se conservó una copia en «{}» y se empezó de cero.",
                    aside.display()
                )),
            })
        }
    }
}

/// Guarda un almacén de forma atómica: escribe un temporal, lo fuerza a disco y lo renombra. Un corte de luz deja el
/// archivo anterior o el nuevo completos, nunca uno a medias.
pub fn save(dir: &Path, name: &str, data: &Value) -> Result<(), String> {
    let path = file_of(dir, name);
    let text = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    let written = File::create(&tmp)
        .and_then(|mut f| f.write_all(text.as_bytes()).and_then(|()| f.sync_all()))
        .and_then(|()| fs::rename(&tmp, &path));
    if let Err(e) = written {
        // Sin esto quedaría un temporal huérfano tras cada intento fallido.
        let _ = fs::remove_file(&tmp);
        return Err(format!("No se pudo guardar {name}.json: {e}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::TempDir;

    #[test]
    fn loaded_serializes_with_the_shape_the_interface_expects() {
        let loaded = Loaded { data: json!({"a": 1}), notice: Some("aviso".into()) };
        assert_eq!(serde_json::to_value(loaded).unwrap(), json!({"data": {"a": 1}, "notice": "aviso"}));
        let empty = Loaded { data: Value::Null, notice: None };
        assert_eq!(serde_json::to_value(empty).unwrap(), json!({"data": null, "notice": null}));
    }

    #[test]
    fn missing_store_loads_as_null() {
        let dir = TempDir::new().unwrap();
        assert_eq!(load(dir.path(), "history").unwrap(), Loaded { data: Value::Null, notice: None });
    }

    #[test]
    fn save_then_load_round_trips_and_leaves_no_temp_file() {
        let dir = TempDir::new().unwrap();
        save(dir.path(), "settings", &json!({"a": 1})).unwrap();
        assert_eq!(load(dir.path(), "settings").unwrap().data, json!({"a": 1}));
        assert!(!dir.path().join("settings.json.tmp").exists());
    }

    #[test]
    fn a_corrupt_store_is_set_aside_not_overwritten() {
        let dir = TempDir::new().unwrap();
        fs::write(dir.path().join("history.json"), "{ esto no es json").unwrap();

        let loaded = load(dir.path(), "history").unwrap();
        assert_eq!(loaded.data, Value::Null);
        assert!(loaded.notice.is_some(), "debe avisar al usuario");

        let kept: Vec<_> = fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with("history.corrupt-"))
            .collect();
        assert_eq!(kept.len(), 1, "queda una copia del archivo dañado");
        assert_eq!(fs::read_to_string(kept[0].path()).unwrap(), "{ esto no es json");
        assert!(!dir.path().join("history.json").exists(), "el nombre queda libre para empezar de cero");
    }

    #[test]
    fn setting_aside_twice_in_the_same_second_keeps_both_copies() {
        let dir = TempDir::new().unwrap();
        for text in ["primero {", "segundo {"] {
            fs::write(dir.path().join("history.json"), text).unwrap();
            load(dir.path(), "history").unwrap();
        }
        let kept = fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with("history.corrupt-"))
            .count();
        assert_eq!(kept, 2, "la segunda copia no pisa a la primera");
    }

    #[test]
    fn a_failed_save_does_not_touch_the_existing_store() {
        let dir = TempDir::new().unwrap();
        save(dir.path(), "profiles", &json!([1, 2])).unwrap();
        // El destino pasa a ser una carpeta: el renombrado falla.
        fs::remove_file(dir.path().join("profiles.json")).unwrap();
        fs::create_dir(dir.path().join("profiles.json")).unwrap();
        assert!(save(dir.path(), "profiles", &json!([3])).is_err());
        assert!(!dir.path().join("profiles.json.tmp").exists(), "no deja temporales");
    }
}
