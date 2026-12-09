//! Pruebas con archivos .rar creados al momento por WinRAR real (`Rar.exe`): RAR4 y RAR5, sólido o no, con y sin
//! contraseña (también con nombres cifrados), de pocos bytes a decenas de MB y con cientos de archivos.
//! Cada caso extrae con el motor de la app y compara el árbol resultante byte a byte con el original.
//!
//! Necesita `Rar.exe` (WinRAR): se busca en `RAR_EXE` o en las rutas habituales. Si no está, las pruebas avisan y
//! terminan sin fallar, para que el resto de la suite siga funcionando en equipos sin WinRAR.
use descompresor_zip_lib::batch::run_batch;
use descompresor_zip_lib::models::{Conflict, ExtractRequest, Finished, JobConfig, Layout, Progress};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::AtomicBool;
use tempfile::TempDir;

fn rar_exe() -> Option<PathBuf> {
    let candidates = [
        std::env::var("RAR_EXE").ok().map(PathBuf::from),
        Some(PathBuf::from(r"C:\Program Files\WinRAR\Rar.exe")),
        Some(PathBuf::from(r"C:\Program Files (x86)\WinRAR\Rar.exe")),
    ];
    candidates.into_iter().flatten().find(|p| p.is_file())
}

/// WinRAR 7 ya no crea RAR4: para ese formato se usa un `Rar.exe` 6.x (variable `RAR4_EXE` o `%LOCALAPPDATA%\rar624`).
fn rar4_exe() -> Option<PathBuf> {
    let local = std::env::var("LOCALAPPDATA").ok().map(|d| PathBuf::from(d).join("rar624").join("Rar.exe"));
    [std::env::var("RAR4_EXE").ok().map(PathBuf::from), local].into_iter().flatten().find(|p| p.is_file())
}

/// Formatos que se pueden generar en este equipo: RAR5 siempre; RAR4 solo si hay un `Rar.exe` capaz de crearlo.
fn versions() -> Vec<&'static str> {
    if rar4_exe().is_some() {
        vec!["5", "4"]
    } else {
        eprintln!("(RAR4 omitido: no hay un Rar.exe 6.x; define RAR4_EXE)");
        vec!["5"]
    }
}

/// Devuelve `Rar.exe` o, si no hay, avisa para que el caso se salte sin romper la suite.
macro_rules! need_rar {
    () => {
        match rar_exe() {
            Some(p) => p,
            None => {
                eprintln!("(se omite: no hay Rar.exe; define RAR_EXE para activar estas pruebas)");
                return;
            }
        }
    };
}

fn noise(len: usize, seed: u64) -> Vec<u8> {
    let mut x = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
    (0..len)
        .map(|_| {
            x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (x >> 33) as u8
        })
        .collect()
}

/// Texto repetitivo: comprime muy bien, al contrario que el ruido.
fn text(len: usize) -> Vec<u8> {
    "Línea de prueba con acentos: año, niño, ñandú. 0123456789\r\n".bytes().cycle().take(len).collect()
}

type Tree = Vec<(String, Vec<u8>)>;

fn small_tree() -> Tree {
    vec![("nota.txt".into(), b"hola".to_vec())]
}

fn many_files(n: usize) -> Tree {
    (0..n).map(|i| (format!("carpeta_{}/sub_{}/doc_{i:03}.txt", i % 7, i % 3), format!("contenido {i}").into_bytes())).collect()
}

fn mixed_tree() -> Tree {
    vec![
        ("vacio.txt".into(), vec![]),
        ("lee me.txt".into(), text(5_000)),
        ("niño/acta ñandú.txt".into(), b"acta".to_vec()),
        ("datos/ruido.bin".into(), noise(2 * 1024 * 1024, 7)),
        ("datos/profundo/a/b/c/d/hoja.csv".into(), text(300_000)),
        ("nombre-muy-largo-".repeat(8) + ".dat", noise(10_000, 3)),
    ]
}

fn heavy_tree() -> Tree {
    vec![("grande/ruido.bin".into(), noise(24 * 1024 * 1024, 11)), ("grande/texto.log".into(), text(16 * 1024 * 1024)), ("pequeño.txt".into(), b"fin".to_vec())]
}

#[derive(Clone, Copy)]
enum Pass {
    None,
    Content(&'static str),
    Names(&'static str), // -hp: cifra también los nombres
}

struct Case {
    name: &'static str,
    /// «4» = RAR 2.9/3.x, «5» = RAR 5.
    version: &'static str,
    solid: bool,
    /// Nivel de compresión de WinRAR, de 0 (solo guardar) a 5.
    level: u8,
    pass: Pass,
    recovery: bool,
}

const BASE: Case = Case { name: "caso", version: "5", solid: false, level: 3, pass: Pass::None, recovery: false };

struct Lab {
    _tmp: TempDir,
    rar: PathBuf,
    src: PathBuf,
    dest: PathBuf,
}

impl Lab {
    fn new(rar: PathBuf) -> Self {
        let tmp = TempDir::new().expect("tmp");
        let (src, dest) = (tmp.path().join("descargas"), tmp.path().join("destino"));
        fs::create_dir_all(&src).expect("src");
        fs::create_dir_all(&dest).expect("dest");
        Lab { _tmp: tmp, rar, src, dest }
    }

    fn write_tree(&self, tree: &Tree) -> PathBuf {
        let root = self.src.join("_origen");
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).expect("origen");
        for (rel, data) in tree {
            let p = root.join(rel);
            fs::create_dir_all(p.parent().unwrap()).expect("dirs");
            fs::write(p, data).expect("archivo");
        }
        root
    }

    /// Crea `<nombre>.rar` con WinRAR y devuelve su ruta. `extra`: modificadores adicionales de Rar.exe.
    fn make(&self, case: &Case, tree: &Tree, extra: &[&str]) -> PathBuf {
        let root = self.write_tree(tree);
        let archive = self.src.join(format!("{}.rar", case.name));
        let exe = if case.version == "4" { rar4_exe().expect("Rar.exe 6.x para RAR4") } else { self.rar.clone() };
        let mut cmd = Command::new(exe);
        cmd.current_dir(&root).args(["a", "-idq", "-r", "-y", &format!("-ma{}", case.version), &format!("-m{}", case.level)]);
        if case.solid {
            cmd.arg("-s");
        }
        if case.recovery {
            cmd.arg("-rr5p");
        }
        match case.pass {
            Pass::None => {}
            Pass::Content(pw) => {
                cmd.arg(format!("-p{pw}"));
            }
            Pass::Names(pw) => {
                cmd.arg(format!("-hp{pw}"));
            }
        }
        cmd.args(extra).arg(&archive).arg("*");
        let out = cmd.output().expect("ejecutar Rar.exe");
        assert!(out.status.success(), "Rar.exe falló: {}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
        archive
    }

    fn cfg(&self) -> JobConfig {
        JobConfig {
            destination: self.dest.to_string_lossy().into_owned(),
            batch_folder: false,
            batch_name: None,
            layout: Layout::PerZip,
            conflict: Conflict::Rename,
            rules: vec![],
            fallback_folder: "Sin clasificar".into(),
            move_originals: false,
        }
    }

    fn run(&self, archive: &Path, password: Option<&str>) -> Finished {
        let key = archive.to_string_lossy().into_owned();
        let passwords: HashMap<String, String> = password.map(|pw| (key.clone(), pw.to_string())).into_iter().collect();
        let req = ExtractRequest { items: vec![key], config: self.cfg(), passwords };
        run_batch(&req, &AtomicBool::new(false), &mut |_: Progress| {})
    }

    /// Comprueba que lo extraído sea idéntico al árbol original (mismos archivos, mismo contenido).
    fn assert_extracted(&self, archive: &Path, tree: &Tree) {
        let out = self.dest.join(archive.file_stem().unwrap());
        for (rel, data) in tree {
            let got = fs::read(out.join(rel)).unwrap_or_else(|e| panic!("falta {rel}: {e}"));
            assert!(got == *data, "contenido distinto en {rel} ({} vs {} bytes)", got.len(), data.len());
        }
        assert_eq!(count_files(&out), tree.len(), "sobran o faltan archivos");
    }
}

fn count_files(dir: &Path) -> usize {
    fs::read_dir(dir).map(|rd| rd.flatten().map(|e| if e.path().is_dir() { count_files(&e.path()) } else { 1 }).sum()).unwrap_or(0)
}

fn status(f: &Finished) -> &str {
    f.results[0].status
}

fn roundtrip(case: &Case, tree: &Tree, password: Option<&str>) {
    let rar = need_rar!();
    let lab = Lab::new(rar);
    let archive = lab.make(case, tree, &[]);
    let fin = lab.run(&archive, password);
    assert_eq!(status(&fin), "done", "{} (RAR{}, clave {:?}): {:?}", case.name, case.version, password, fin.results[0].message);
    assert_eq!(fin.results[0].files, tree.len() as u64,"{}: cantidad de archivos informada", case.name);
    lab.assert_extracted(&archive, tree);
}

// ───────────── formato y compresión ─────────────

#[test]
fn rar5_and_rar4_extract_the_same_content_in_every_layout() {
    for version in versions() {
        for solid in [false, true] {
            for level in [0, 3, 5] {
                let case = Case { name: "formato", version, solid, level, ..BASE };
                roundtrip(&case, &mixed_tree(), None);
            }
        }
    }
}

#[test]
fn tiny_single_file_archive() {
    for version in versions() {
        roundtrip(&Case { name: "minimo", version, ..BASE }, &small_tree(), None);
    }
}

#[test]
fn hundreds_of_files_in_nested_folders() {
    for (version, solid) in versions().into_iter().flat_map(|v| [(v, false), (v, true)]) {
        roundtrip(&Case { name: "muchos", version, solid, ..BASE }, &many_files(400), None);
    }
}

#[test]
fn large_archives_of_tens_of_megabytes() {
    roundtrip(&Case { name: "pesado5", ..BASE }, &heavy_tree(), None);
    if rar4_exe().is_some() {
        roundtrip(&Case { name: "pesado4", version: "4", solid: true, ..BASE }, &heavy_tree(), None);
    }
}

#[test]
fn archive_with_recovery_record_extracts() {
    roundtrip(&Case { name: "recuperable", recovery: true, ..BASE }, &mixed_tree(), None);
}

// ───────────── contraseñas ─────────────

const PASSWORDS: [&str; 6] = ["clave123", "x", "ñandú", "con espacios", "a&b!%", "¡Ñandú! con espacios & %"];

#[test]
fn content_password_in_both_formats_and_with_tricky_characters() {
    for version in versions() {
        for solid in [false, true] {
            for pw in PASSWORDS {
                let case = Case { name: "clave", version, solid, pass: Pass::Content(pw), ..BASE };
                roundtrip(&case, &mixed_tree(), Some(pw));
            }
        }
    }
}

#[test]
fn encrypted_names_in_both_formats() {
    for version in versions() {
        for pw in PASSWORDS {
            let case = Case { name: "oculto", version, pass: Pass::Names(pw), ..BASE };
            roundtrip(&case, &mixed_tree(), Some(pw));
        }
    }
}

#[test]
fn large_encrypted_archive() {
    roundtrip(&Case { name: "pesadoclave", pass: Pass::Content("clave123"), ..BASE }, &heavy_tree(), Some("clave123"));
}

#[test]
fn missing_and_wrong_password_never_write_anything() {
    let rar = need_rar!();
    for version in versions() {
        for pass in [Pass::Content("correcta"), Pass::Names("correcta")] {
            let lab = Lab::new(rar.clone());
            let archive = lab.make(&Case { name: "protegido", version, pass, ..BASE }, &mixed_tree(), &[]);
            assert_eq!(status(&lab.run(&archive, None)), "needs-password", "v{version}");
            assert_eq!(status(&lab.run(&archive, Some("incorrecta"))), "wrong-password", "v{version}");
            assert_eq!(count_files(&lab.dest), 0, "con clave mala no debe escribir nada (v{version})");
            assert_eq!(status(&lab.run(&archive, Some("correcta"))), "done", "v{version}");
        }
    }
}

// ───────────── archivos problemáticos ─────────────

#[test]
fn truncated_archives_are_reported_not_crashed() {
    let rar = need_rar!();
    for version in versions() {
        let lab = Lab::new(rar.clone());
        let archive = lab.make(&Case { name: "cortado", version, ..BASE }, &mixed_tree(), &[]);
        let bytes = fs::read(&archive).unwrap();
        fs::write(&archive, &bytes[..bytes.len() / 2]).unwrap();
        let fin = lab.run(&archive, None);
        assert_ne!(status(&fin), "done", "un RAR cortado por la mitad no puede darse por bueno (v{version})");
    }
}

#[test]
fn flipped_bytes_are_detected_by_the_checksums() {
    let rar = need_rar!();
    let lab = Lab::new(rar);
    let archive = lab.make(&Case { name: "danado", level: 0, ..BASE }, &vec![("datos.bin".into(), noise(500_000, 5))], &[]);
    let mut bytes = fs::read(&archive).unwrap();
    let mid = bytes.len() / 2;
    for b in &mut bytes[mid..mid + 64] {
        *b ^= 0xFF;
    }
    fs::write(&archive, bytes).unwrap();
    assert_eq!(status(&lab.run(&archive, None)), "error", "datos alterados: debe informar error, no un éxito silencioso");
}

#[test]
fn multi_volume_set_extracts_from_the_first_part() {
    let rar = need_rar!();
    let lab = Lab::new(rar);
    let tree = vec![("grande/ruido.bin".into(), noise(5 * 1024 * 1024, 9)), ("nota.txt".into(), b"fin".to_vec())];
    let first = lab.make(&Case { name: "partido", ..BASE }, &tree, &["-v1m"]);
    let first = if first.exists() { first } else { lab.src.join("partido.part1.rar") };
    let fin = lab.run(&first, None);
    assert_eq!(status(&fin), "done", "{:?}", fin.results[0].message);
    lab.assert_extracted(&lab.src.join(first.file_name().unwrap()), &tree);
}
