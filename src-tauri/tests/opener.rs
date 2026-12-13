//! Abrir carpetas sin lanzar el explorador: con `VALI_FILE_DECOMPRESSOR_OPENER_LOG` el lanzador solo anota qué abriría.
//! Va en su propio archivo (su propio proceso) porque la variable de entorno es global.

#![cfg(debug_assertions)] // el registro solo existe en depuración

use descompresor_zip_lib::opener::{launch_opener, local_folder, Action};
use std::fs;

#[test]
fn anota_la_ruta_canonica_y_no_abre_nada() {
    let dir = tempfile::tempdir().unwrap();
    let log = dir.path().join("opener.log");
    let carpeta = dir.path().join("lote");
    fs::create_dir(&carpeta).unwrap();
    std::env::set_var("VALI_FILE_DECOMPRESSOR_OPENER_LOG", &log);

    let ruta = local_folder(&carpeta.join("..").join("lote").to_string_lossy()).unwrap();
    let mut abierto = false;
    launch_opener(Action::Open, &ruta, || {
        abierto = true;
        Ok(())
    })
    .unwrap();

    assert!(!abierto, "con el registro activo no se debe abrir nada");
    let anotado = fs::read_to_string(&log).unwrap();
    assert_eq!(anotado, format!("open\t{}\n", ruta.display()));
    assert!(!anotado.contains(r"\?\"), "la ruta anotada va sin prefijo verbatim: {anotado:?}");
}
