//! Pruebas reales con zips cifrados y sin cifrar: los tres esquemas habituales (AES-256, AES-192/128 y el
//! clásico ZipCrypto), contraseñas por zip, errores, reintentos y movimiento de originales.
use descompresor_zip_lib::batch::run_batch;
use descompresor_zip_lib::extract::inspect;
use descompresor_zip_lib::models::{Conflict, ExtractRequest, Finished, JobConfig, Layout, Progress};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use tempfile::TempDir;
use zip::write::SimpleFileOptions;
use zip::{AesMode, ZipWriter};

/// Generado con `tar --options zip:encryption=traditional`: ZipCrypto, contraseña «vieja456», `nota.txt`.
const ZIPCRYPTO: &[u8] = include_bytes!("fixtures/zipcrypto.zip");
const ZIPCRYPTO_PASSWORD: &str = "vieja456";
const ZIPCRYPTO_CONTENT: &[u8] = b"hola legacy\r\n";

struct Env {
    _tmp: TempDir,
    src: PathBuf,
    dest: PathBuf,
}

impl Env {
    fn new() -> Self {
        let tmp = TempDir::new().expect("tmp");
        let (src, dest) = (tmp.path().join("descargas"), tmp.path().join("destino"));
        fs::create_dir_all(&src).expect("src");
        fs::create_dir_all(&dest).expect("dest");
        Env { _tmp: tmp, src, dest }
    }

    fn zip(&self, name: &str, entries: &[(&str, &[u8])], aes: Option<(AesMode, &str)>) -> PathBuf {
        let path = self.src.join(name);
        let mut w = ZipWriter::new(File::create(&path).expect("crear zip"));
        let mut opts = SimpleFileOptions::default();
        if let Some((mode, pw)) = aes {
            opts = opts.with_aes_encryption(mode, pw);
        }
        for (entry, data) in entries {
            w.start_file(*entry, opts).expect("start_file");
            w.write_all(data).expect("write");
        }
        w.finish().expect("finish");
        path
    }

    fn legacy(&self, name: &str) -> PathBuf {
        let path = self.src.join(name);
        fs::write(&path, ZIPCRYPTO).expect("fixture zipcrypto");
        path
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
}

fn s(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

fn run(items: &[&Path], cfg: JobConfig, passwords: &[(&Path, &str)]) -> Finished {
    let req = ExtractRequest {
        items: items.iter().map(|p| s(p)).collect(),
        config: cfg,
        passwords: passwords.iter().map(|(p, pw)| (s(p), pw.to_string())).collect::<HashMap<_, _>>(),
    };
    let cancel = AtomicBool::new(false);
    run_batch(&req, &cancel, &mut |_: Progress| {})
}

fn status<'a>(f: &'a Finished, zip: &Path) -> &'a str {
    f.results.iter().find(|r| r.path == s(zip)).map(|r| r.status).expect("resultado del zip")
}

fn count_files(dir: &Path) -> usize {
    fs::read_dir(dir)
        .map(|rd| rd.flatten().map(|e| if e.path().is_dir() { count_files(&e.path()) } else { 1 }).sum())
        .unwrap_or(0)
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

// ───────────── ZipCrypto (cifrado clásico) ─────────────

#[test]
fn zipcrypto_is_detected_as_encrypted_by_the_preview() {
    let env = Env::new();
    let zip = env.legacy("viejo.zip");
    let row = inspect(&s(&zip), &env.cfg());
    assert!(row.encrypted, "ZipCrypto debe marcarse como cifrado");
    assert!(row.error.is_none(), "{:?}", row.error);
    assert_eq!(row.entries, 1);
}

#[test]
fn zipcrypto_needs_password_rejects_the_wrong_one_and_extracts_with_the_right_one() {
    let env = Env::new();
    let zip = env.legacy("viejo.zip");

    let none = run(&[&zip], env.cfg(), &[]);
    assert_eq!(status(&none, &zip), "needs-password");

    let wrong = run(&[&zip], env.cfg(), &[(&zip, "no-es-esta")]);
    assert_eq!(status(&wrong, &zip), "wrong-password");
    assert_eq!(count_files(&env.dest), 0, "una clave incorrecta no escribe nada");

    let ok = run(&[&zip], env.cfg(), &[(&zip, ZIPCRYPTO_PASSWORD)]);
    assert_eq!(status(&ok, &zip), "done");
    assert_eq!(fs::read(env.dest.join("viejo").join("nota.txt")).expect("nota.txt"), ZIPCRYPTO_CONTENT);
}

// ───────────── Esquemas AES ─────────────

#[test]
fn aes128_aes192_and_aes256_all_extract_with_their_password() {
    let env = Env::new();
    let modes = [("a128.zip", AesMode::Aes128, "uno"), ("a192.zip", AesMode::Aes192, "dos"), ("a256.zip", AesMode::Aes256, "tres")];
    let zips: Vec<(PathBuf, &str)> = modes.iter().map(|(n, m, pw)| (env.zip(n, &[("dato.txt", n.as_bytes())], Some((*m, pw))), *pw)).collect();
    for (zip, _) in &zips {
        assert!(inspect(&s(zip), &env.cfg()).encrypted);
    }
    let items: Vec<&Path> = zips.iter().map(|(z, _)| z.as_path()).collect();
    let passwords: Vec<(&Path, &str)> = zips.iter().map(|(z, pw)| (z.as_path(), *pw)).collect();
    let fin = run(&items, env.cfg(), &passwords);
    assert!(fin.results.iter().all(|r| r.status == "done"));
    for (name, _, _) in modes {
        let stem = name.trim_end_matches(".zip");
        assert_eq!(fs::read(env.dest.join(stem).join("dato.txt")).expect("dato.txt"), name.as_bytes());
    }
}

#[test]
fn special_characters_in_the_password_work() {
    let env = Env::new();
    let pw = "p@ss wörd/\\:*?\"<>|ñ😀 con espacios";
    let zip = env.zip("raro.zip", &[("x.txt", b"ok")], Some((AesMode::Aes256, pw)));
    let fin = run(&[&zip], env.cfg(), &[(&zip, pw)]);
    assert_eq!(status(&fin, &zip), "done");
}

// ───────────── Lotes mezclados ─────────────

#[test]
fn every_scheme_plus_plain_corrupt_and_empty_in_one_batch_each_with_its_own_password() {
    let env = Env::new();
    let aes256 = env.zip("A256_20261201.zip", &[("a.txt", b"256")], Some((AesMode::Aes256, "clave-256")));
    let aes128 = env.zip("A128_20261201.zip", &[("a.txt", b"128")], Some((AesMode::Aes128, "clave-128")));
    let legacy = env.legacy("VIEJO_20261201.zip");
    let plain = env.zip("PLANO_20261201.zip", &[("a.txt", b"plano"), ("b.txt", b"dos")], None);
    let corrupt = env.src.join("roto.zip");
    fs::write(&corrupt, b"esto no es un zip").expect("roto");
    let empty = env.zip("vacio.zip", &[], None);

    let items = [aes256.as_path(), aes128.as_path(), legacy.as_path(), plain.as_path(), corrupt.as_path(), empty.as_path()];
    let fin = run(&items, env.cfg(), &[(&aes256, "clave-256"), (&aes128, "clave-128"), (&legacy, ZIPCRYPTO_PASSWORD)]);

    assert_eq!(status(&fin, &aes256), "done");
    assert_eq!(status(&fin, &aes128), "done");
    assert_eq!(status(&fin, &legacy), "done");
    assert_eq!(status(&fin, &plain), "done");
    assert_eq!(status(&fin, &corrupt), "error");
    assert_eq!(status(&fin, &empty), "done");
    assert_eq!(fs::read(env.dest.join("A256_20261201").join("a.txt")).expect("a256"), b"256");
    assert_eq!(fs::read(env.dest.join("A128_20261201").join("a.txt")).expect("a128"), b"128");
    assert_eq!(fs::read(env.dest.join("VIEJO_20261201").join("nota.txt")).expect("viejo"), ZIPCRYPTO_CONTENT);
    assert_eq!(count_files(&env.dest.join("PLANO_20261201")), 2);
}

#[test]
fn a_wrong_password_on_one_zip_does_not_affect_the_others() {
    let env = Env::new();
    let a = env.zip("A.zip", &[("a.txt", b"a")], Some((AesMode::Aes256, "pa")));
    let b = env.zip("B.zip", &[("b.txt", b"b")], Some((AesMode::Aes256, "pb")));
    let c = env.zip("C.zip", &[("c.txt", b"c")], Some((AesMode::Aes256, "pc")));
    // B recibe la clave de A: solo B debe fallar.
    let fin = run(&[&a, &b, &c], env.cfg(), &[(&a, "pa"), (&b, "pa"), (&c, "pc")]);
    assert_eq!(status(&fin, &a), "done");
    assert_eq!(status(&fin, &b), "wrong-password");
    assert_eq!(status(&fin, &c), "done");
    assert!(!env.dest.join("B").exists(), "el zip con clave incorrecta no deja carpeta");
}

#[test]
fn the_same_password_can_be_reused_across_zips_and_is_ignored_by_plain_ones() {
    let env = Env::new();
    let zips = [
        env.zip("U1.zip", &[("x.txt", b"1")], Some((AesMode::Aes256, "comun"))),
        env.zip("U2.zip", &[("x.txt", b"2")], Some((AesMode::Aes192, "comun"))),
        env.zip("U3.zip", &[("x.txt", b"3")], Some((AesMode::Aes128, "comun"))),
        env.zip("SIN.zip", &[("x.txt", b"4")], None),
    ];
    let items: Vec<&Path> = zips.iter().map(|z| z.as_path()).collect();
    let passwords: Vec<(&Path, &str)> = items.iter().map(|z| (*z, "comun")).collect();
    let fin = run(&items, env.cfg(), &passwords);
    assert!(fin.results.iter().all(|r| r.status == "done"), "una clave de más en un zip sin cifrar no estorba");
}

// ───────────── Integridad y estructura ─────────────

#[test]
fn encrypted_zip_keeps_bytes_empty_files_nested_folders_and_unicode_names() {
    let env = Env::new();
    let big = noise(3 * 1024 * 1024, 11);
    let zip = env.zip(
        "complejo.zip",
        &[("grande.bin", &big), ("vacío.txt", b""), ("sub/niño/acta ñandú.txt", "acta del año".as_bytes()), ("a/b/c/d/profundo.txt", b"hondo")],
        Some((AesMode::Aes256, "s3creto")),
    );
    let fin = run(&[&zip], env.cfg(), &[(&zip, "s3creto")]);
    assert_eq!(status(&fin, &zip), "done");
    let out = env.dest.join("complejo");
    assert_eq!(fs::read(out.join("grande.bin")).expect("grande"), big);
    assert_eq!(fs::read(out.join("vacío.txt")).expect("vacío"), b"");
    assert_eq!(fs::read(out.join("sub").join("niño").join("acta ñandú.txt")).expect("acta"), "acta del año".as_bytes());
    assert_eq!(fs::read(out.join("a/b/c/d/profundo.txt")).expect("profundo"), b"hondo");
}

#[test]
fn encrypted_zips_follow_tagging_rules_and_the_merged_layout() {
    let env = Env::new();
    let zip = env.zip("ACME_20261207.zip", &[("r.txt", b"x")], Some((AesMode::Aes256, "pw")));
    let mut cfg = env.cfg();
    cfg.rules = vec![descompresor_zip_lib::models::Rule {
        id: "r".into(),
        name: "cliente".into(),
        pattern: r"^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})".into(),
        folder: "{cliente}/{anio}-{mes}".into(),
    }];
    let per_zip = run(&[&zip], cfg.clone(), &[(&zip, "pw")]);
    assert_eq!(status(&per_zip, &zip), "done");
    assert!(env.dest.join("ACME").join("2026-12").join("ACME_20261207").join("r.txt").exists());

    cfg.layout = Layout::Merged;
    cfg.conflict = Conflict::Skip;
    let merged = run(&[&zip], cfg, &[(&zip, "pw")]);
    assert_eq!(status(&merged, &zip), "done");
    assert!(env.dest.join("ACME").join("2026-12").join("r.txt").exists());
}

// ───────────── Reintentos y originales ─────────────

#[test]
fn retrying_only_the_pending_zip_does_not_duplicate_what_was_already_extracted() {
    let env = Env::new();
    let plain = env.zip("PLANO.zip", &[("p.txt", b"p")], None);
    let locked = env.zip("CIFRADO.zip", &[("c.txt", b"c")], Some((AesMode::Aes256, "pw")));

    let first = run(&[&plain, &locked], env.cfg(), &[]);
    assert_eq!(status(&first, &plain), "done");
    assert_eq!(status(&first, &locked), "needs-password");

    let retry = run(&[&locked], env.cfg(), &[(&locked, "pw")]);
    assert_eq!(status(&retry, &locked), "done");
    assert_eq!(count_files(&env.dest), 2, "un archivo por zip, sin copias «(1)»");
    assert!(env.dest.join("PLANO").join("p.txt").exists() && env.dest.join("CIFRADO").join("c.txt").exists());
}

#[test]
fn only_successfully_decrypted_originals_are_moved_to_procesados() {
    let env = Env::new();
    let ok = env.zip("BIEN.zip", &[("a.txt", b"a")], Some((AesMode::Aes256, "pw")));
    let wrong = env.zip("MAL.zip", &[("b.txt", b"b")], Some((AesMode::Aes256, "otra")));
    let missing = env.legacy("SINCLAVE.zip");
    let mut cfg = env.cfg();
    cfg.move_originals = true;
    let fin = run(&[&ok, &wrong, &missing], cfg, &[(&ok, "pw"), (&wrong, "incorrecta")]);

    assert_eq!(status(&fin, &ok), "done");
    assert_eq!(status(&fin, &wrong), "wrong-password");
    assert_eq!(status(&fin, &missing), "needs-password");
    assert!(!ok.exists() && env.src.join("procesados").join("BIEN.zip").exists(), "el exitoso se mueve");
    assert!(wrong.exists() && missing.exists(), "los pendientes se quedan donde estaban");
    assert!(!env.src.join("procesados").join("MAL.zip").exists());
}
