//! Pruebas reales con archivos 7-Zip (.7z) y WinRAR (.rar), con y sin contraseña, solos y mezclados con ZIP.
//! Los .7z se generan aquí mismo; los .rar son fixtures reales de la biblioteca UnRAR (ver tests/fixtures).
use descompresor_zip_lib::batch::{expand_paths, run_batch};
use descompresor_zip_lib::extract::inspect;
use descompresor_zip_lib::models::{Conflict, ExtractRequest, Finished, JobConfig, Layout, Progress, Rule};
use sevenz_rust2::encoder_options::AesEncoderOptions;
use sevenz_rust2::{ArchiveEntry, ArchiveWriter, EncoderMethod};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tempfile::TempDir;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

const RAR_PLAIN: &[u8] = include_bytes!("fixtures/rar-solid.rar"); // .gitignore = "target\nCargo.lock\n"
const RAR_VERSION: &[u8] = include_bytes!("fixtures/rar-version.rar"); // VERSION = "unrar-0.4.0"
const RAR_UNICODE: &[u8] = include_bytes!("fixtures/rar-unicode.rar"); // un archivo con nombre unicode
const RAR_CRYPTED: &[u8] = include_bytes!("fixtures/rar-crypted.rar"); // clave «unrar»
const RAR_HIDDEN: &[u8] = include_bytes!("fixtures/rar-comment-hpw-password.rar"); // clave «password», nombres cifrados
const GITIGNORE: &[u8] = b"target\nCargo.lock\n";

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

    fn rar(&self, name: &str, bytes: &[u8]) -> PathBuf {
        let p = self.src.join(name);
        fs::write(&p, bytes).expect("rar");
        p
    }

    /// `password`: Some((clave, ¿cifrar también los nombres?)).
    fn sevenz(&self, name: &str, entries: &[(&str, &[u8])], password: Option<(&str, bool)>) -> PathBuf {
        let p = self.src.join(name);
        let mut w = ArchiveWriter::create(&p).expect("crear 7z");
        match password {
            Some((pw, hide_names)) => {
                w.set_content_methods(vec![AesEncoderOptions::new(pw.into()).into(), EncoderMethod::LZMA2.into()]);
                w.set_encrypt_header(hide_names);
            }
            None => w.set_encrypt_header(false),
        }
        for (entry, data) in entries {
            if entry.ends_with('/') {
                w.push_archive_entry::<&[u8]>(ArchiveEntry::new_directory(entry), None).expect("dir");
            } else {
                w.push_archive_entry(ArchiveEntry::new_file(entry), Some(*data)).expect("file");
            }
        }
        w.finish().expect("finish");
        p
    }

    fn zip(&self, name: &str, entries: &[(&str, &[u8])]) -> PathBuf {
        let p = self.src.join(name);
        let mut w = ZipWriter::new(File::create(&p).expect("zip"));
        for (entry, data) in entries {
            w.start_file(*entry, SimpleFileOptions::default()).expect("start");
            w.write_all(data).expect("write");
        }
        w.finish().expect("finish");
        p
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

fn request(items: &[&Path], cfg: JobConfig, passwords: &[(&Path, &str)]) -> ExtractRequest {
    ExtractRequest {
        items: items.iter().map(|p| s(p)).collect(),
        config: cfg,
        passwords: passwords.iter().map(|(p, pw)| (s(p), pw.to_string())).collect::<HashMap<_, _>>(),
    }
}

fn run(items: &[&Path], cfg: JobConfig, passwords: &[(&Path, &str)]) -> Finished {
    let cancel = AtomicBool::new(false);
    run_batch(&request(items, cfg, passwords), &cancel, &mut |_: Progress| {})
}

fn status<'a>(f: &'a Finished, zip: &Path) -> &'a str {
    f.results.iter().find(|r| r.path == s(zip)).map(|r| r.status).expect("resultado")
}

fn read(p: &Path) -> Vec<u8> {
    fs::read(p).unwrap_or_else(|e| panic!("no se pudo leer {}: {e}", p.display()))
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

// ───────────── RAR ─────────────

#[test]
fn rar_without_password_extracts_with_exact_content_and_unicode_names() {
    let env = Env::new();
    let plain = env.rar("PLANO.rar", RAR_PLAIN);
    let version = env.rar("VERSION.rar", RAR_VERSION);
    let unicode = env.rar("UNI.rar", RAR_UNICODE);
    let fin = run(&[&plain, &version, &unicode], env.cfg(), &[]);
    assert!(fin.results.iter().all(|r| r.status == "done"), "{:?}", fin.results.iter().map(|r| (r.status, &r.message)).collect::<Vec<_>>());
    assert_eq!(read(&env.dest.join("PLANO").join(".gitignore")), GITIGNORE);
    assert_eq!(read(&env.dest.join("VERSION").join("VERSION")), b"unrar-0.4.0");
    assert_eq!(count_files(&env.dest.join("UNI")), 1);
}

#[test]
fn rar_preview_reports_counts_and_encryption() {
    let env = Env::new();
    let plain = inspect(&s(&env.rar("a.rar", RAR_PLAIN)), &env.cfg());
    assert_eq!((plain.entries, plain.uncompressed_bytes, plain.encrypted, plain.error.is_none()), (1, 18, false, true));
    let crypted = inspect(&s(&env.rar("b.rar", RAR_CRYPTED)), &env.cfg());
    assert!(crypted.encrypted && crypted.error.is_none() && crypted.entries == 1);
    let hidden = inspect(&s(&env.rar("c.rar", RAR_HIDDEN)), &env.cfg());
    assert!(hidden.encrypted && hidden.error.is_none(), "nombres cifrados: se pide la clave, no se marca dañado");
}

#[test]
fn rar_encrypted_needs_rejects_wrong_and_accepts_right_password() {
    let env = Env::new();
    let rar = env.rar("SECRETO.rar", RAR_CRYPTED);
    assert_eq!(status(&run(&[&rar], env.cfg(), &[]), &rar), "needs-password");
    assert_eq!(status(&run(&[&rar], env.cfg(), &[(&rar, "mala")]), &rar), "wrong-password");
    assert_eq!(count_files(&env.dest), 0, "con clave incorrecta no se escribe nada");
    assert_eq!(status(&run(&[&rar], env.cfg(), &[(&rar, "unrar")]), &rar), "done");
    assert_eq!(read(&env.dest.join("SECRETO").join(".gitignore")), GITIGNORE);
}

#[test]
fn rar_with_encrypted_names_works_the_same_way() {
    let env = Env::new();
    let rar = env.rar("OCULTO.rar", RAR_HIDDEN);
    assert_eq!(status(&run(&[&rar], env.cfg(), &[]), &rar), "needs-password");
    assert_eq!(status(&run(&[&rar], env.cfg(), &[(&rar, "mala")]), &rar), "wrong-password");
    assert_eq!(count_files(&env.dest), 0);
    assert_eq!(status(&run(&[&rar], env.cfg(), &[(&rar, "password")]), &rar), "done");
    assert_eq!(read(&env.dest.join("OCULTO").join(".gitignore")), GITIGNORE);
}

#[test]
fn rar_conflict_policies_rename_skip_and_overwrite() {
    let env = Env::new();
    let rar = env.rar("X.rar", RAR_PLAIN);
    run(&[&rar], env.cfg(), &[]);
    let out = env.dest.join("X");

    let mut cfg = env.cfg();
    cfg.conflict = Conflict::Rename;
    run(&[&rar], cfg.clone(), &[]);
    assert_eq!(read(&out.join(".gitignore (1)")), GITIGNORE, "conserva ambos");

    fs::write(out.join(".gitignore"), b"cambiado a mano").expect("editar");
    cfg.conflict = Conflict::Skip;
    let skipped = run(&[&rar], cfg.clone(), &[]);
    assert_eq!(skipped.results[0].skipped, 1);
    assert_eq!(read(&out.join(".gitignore")), b"cambiado a mano", "omitir respeta lo existente");

    cfg.conflict = Conflict::Overwrite;
    run(&[&rar], cfg, &[]);
    assert_eq!(read(&out.join(".gitignore")), GITIGNORE, "sobrescribir restaura el original");
}

#[test]
fn damaged_rar_is_reported_without_stopping_the_batch() {
    let env = Env::new();
    let bad = env.rar("roto.rar", b"esto no es un rar de verdad");
    let cut = env.rar("cortado.rar", &RAR_CRYPTED[..RAR_CRYPTED.len() / 2]);
    let good = env.rar("bien.rar", RAR_PLAIN);
    assert!(inspect(&s(&bad), &env.cfg()).error.is_some());
    let fin = run(&[&bad, &cut, &good], env.cfg(), &[(&cut, "unrar")]);
    assert_eq!(status(&fin, &bad), "error");
    assert_ne!(status(&fin, &cut), "done", "un RAR cortado nunca se da por extraído");
    assert_eq!(status(&fin, &good), "done");
}

// ───────────── 7z ─────────────

#[test]
fn sevenz_plain_keeps_bytes_folders_empty_files_and_unicode() {
    let env = Env::new();
    let big = noise(3 * 1024 * 1024, 7);
    let sz = env.sevenz(
        "COMPLETO.7z",
        &[("grande.bin", &big), ("vacío.txt", b""), ("carpeta vacía/", b""), ("sub/niño/acta ñandú.txt", "acta del año".as_bytes()), ("a/b/c/d/hondo.txt", b"hondo")],
        None,
    );
    let row = inspect(&s(&sz), &env.cfg());
    assert!(row.error.is_none() && !row.encrypted, "{:?}", row.error);
    assert_eq!(row.entries, 4);
    assert_eq!(row.uncompressed_bytes, big.len() as u64 + "acta del año".len() as u64 + 5);

    let fin = run(&[&sz], env.cfg(), &[]);
    assert_eq!(status(&fin, &sz), "done");
    let out = env.dest.join("COMPLETO");
    assert_eq!(read(&out.join("grande.bin")), big);
    assert_eq!(read(&out.join("vacío.txt")), b"");
    assert!(out.join("carpeta vacía").is_dir());
    assert_eq!(read(&out.join("sub").join("niño").join("acta ñandú.txt")), "acta del año".as_bytes());
    assert_eq!(read(&out.join("a/b/c/d/hondo.txt")), b"hondo");
}

#[test]
fn sevenz_with_encrypted_content_needs_rejects_and_accepts_password() {
    let env = Env::new();
    let sz = env.sevenz("CLAVE.7z", &[("a.txt", b"alfa"), ("b.txt", b"beta")], Some(("s3creto", false)));
    let row = inspect(&s(&sz), &env.cfg());
    assert!(row.encrypted && row.error.is_none() && row.entries == 2, "con nombres visibles se cuenta y se marca cifrado");

    assert_eq!(status(&run(&[&sz], env.cfg(), &[]), &sz), "needs-password");
    assert_eq!(status(&run(&[&sz], env.cfg(), &[(&sz, "otra")]), &sz), "wrong-password");
    assert_eq!(count_files(&env.dest), 0, "con clave incorrecta no se escribe nada");
    assert_eq!(status(&run(&[&sz], env.cfg(), &[(&sz, "s3creto")]), &sz), "done");
    assert_eq!(read(&env.dest.join("CLAVE").join("b.txt")), b"beta");
}

#[test]
fn sevenz_with_encrypted_names_needs_rejects_and_accepts_password() {
    let env = Env::new();
    let sz = env.sevenz("OCULTO.7z", &[("a.txt", b"alfa"), ("sub/b.txt", b"beta")], Some(("clave ñ 😀", true)));
    let row = inspect(&s(&sz), &env.cfg());
    assert!(row.encrypted && row.error.is_none(), "no se puede listar sin la clave, pero no está dañado: {:?}", row.error);

    assert_eq!(status(&run(&[&sz], env.cfg(), &[]), &sz), "needs-password");
    assert_eq!(status(&run(&[&sz], env.cfg(), &[(&sz, "mala")]), &sz), "wrong-password");
    assert_eq!(count_files(&env.dest), 0);
    assert_eq!(status(&run(&[&sz], env.cfg(), &[(&sz, "clave ñ 😀")]), &sz), "done");
    assert_eq!(read(&env.dest.join("OCULTO").join("sub").join("b.txt")), b"beta");
}

#[test]
fn sevenz_conflict_policies_rename_skip_and_overwrite() {
    let env = Env::new();
    let sz = env.sevenz("X.7z", &[("a.txt", b"original"), ("b.txt", b"otro")], None);
    run(&[&sz], env.cfg(), &[]);
    let out = env.dest.join("X");

    let mut cfg = env.cfg();
    run(&[&sz], cfg.clone(), &[]);
    assert_eq!(read(&out.join("a (1).txt")), b"original");

    fs::write(out.join("a.txt"), b"cambiado").expect("editar");
    cfg.conflict = Conflict::Skip;
    let r = run(&[&sz], cfg.clone(), &[]);
    assert_eq!(r.results[0].skipped, 2);
    assert_eq!(read(&out.join("a.txt")), b"cambiado");

    cfg.conflict = Conflict::Overwrite;
    run(&[&sz], cfg, &[]);
    assert_eq!(read(&out.join("a.txt")), b"original");
}

#[test]
fn sevenz_entries_cannot_escape_the_destination() {
    let env = Env::new();
    let sz = env.sevenz("MALO.7z", &[("../fuera.txt", b"no"), ("ok.txt", b"si")], None);
    let fin = run(&[&sz], env.cfg(), &[]);
    assert_eq!(status(&fin, &sz), "done");
    assert!(fin.results[0].skipped >= 1);
    assert!(!env.dest.join("fuera.txt").exists() && !env.dest.parent().unwrap().join("fuera.txt").exists());
    assert_eq!(read(&env.dest.join("MALO").join("ok.txt")), b"si");
}

#[test]
fn damaged_and_truncated_sevenz_fail_alone() {
    let env = Env::new();
    let good = env.sevenz("BIEN.7z", &[("a.txt", b"a")], None);
    let junk = env.src.join("basura.7z");
    fs::write(&junk, b"7z\xBC\xAF\x27\x1C\x00\x04esto no es un 7z").expect("junk");
    let cut = env.sevenz("CORTADO.7z", &[("grande.bin", &noise(500_000, 3))], None);
    let bytes = read(&cut);
    fs::write(&cut, &bytes[..bytes.len() / 2]).expect("truncar");

    assert!(inspect(&s(&junk), &env.cfg()).error.is_some());
    assert!(inspect(&s(&cut), &env.cfg()).error.is_some());
    let fin = run(&[&junk, &cut, &good], env.cfg(), &[]);
    assert_eq!(status(&fin, &junk), "error");
    assert_eq!(status(&fin, &cut), "error");
    assert_eq!(status(&fin, &good), "done");
}

#[test]
fn cancelling_in_the_middle_of_a_sevenz_stops_it() {
    let env = Env::new();
    let data: Vec<(String, Vec<u8>)> = (0..200).map(|i| (format!("f{i:03}.bin"), noise(20_000, i))).collect();
    let entries: Vec<(&str, &[u8])> = data.iter().map(|(n, d)| (n.as_str(), d.as_slice())).collect();
    let sz = env.sevenz("MUCHOS.7z", &entries, None);
    let cancel = AtomicBool::new(false);
    let fin = run_batch(&request(&[&sz], env.cfg(), &[]), &cancel, &mut |p: Progress| {
        if p.status == "running" && p.done_files >= 5 {
            cancel.store(true, Ordering::Relaxed);
        }
    });
    assert_eq!(status(&fin, &sz), "cancelled");
    assert!(count_files(&env.dest) < 200, "se detuvo antes de terminar");
}

// ───────────── Mezclas y resto de la app ─────────────

fn client_rules() -> Vec<Rule> {
    vec![Rule {
        id: "r".into(),
        name: "cliente".into(),
        pattern: r"^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})".into(),
        folder: "{cliente}/{anio}-{mes}".into(),
    }]
}

#[test]
fn zip_7z_and_rar_in_one_batch_each_with_its_own_password() {
    let env = Env::new();
    let zip = env.zip("ACME_20261207.zip", &[("z.txt", b"zip")]);
    let sz = env.sevenz("GLOBEX_20261201.7z", &[("s.txt", b"siete")], Some(("pw7", false)));
    let sz_hidden = env.sevenz("INITECH_20261115.7z", &[("h.txt", b"oculto")], Some(("pwh", true)));
    let rar = env.rar("LEGACY_20261110.rar", RAR_CRYPTED);
    let rar_plain = env.rar("PLANO_20261105.rar", RAR_PLAIN);
    let mut cfg = env.cfg();
    cfg.rules = client_rules();

    let items = [zip.as_path(), sz.as_path(), sz_hidden.as_path(), rar.as_path(), rar_plain.as_path()];
    let fin = run(&items, cfg, &[(&sz, "pw7"), (&sz_hidden, "pwh"), (&rar, "unrar")]);
    assert!(fin.results.iter().all(|r| r.status == "done"), "{:?}", fin.results.iter().map(|r| (&r.path, r.status, &r.message)).collect::<Vec<_>>());
    assert_eq!(read(&env.dest.join("ACME").join("2026-12").join("ACME_20261207").join("z.txt")), b"zip");
    assert_eq!(read(&env.dest.join("GLOBEX").join("2026-12").join("GLOBEX_20261201").join("s.txt")), b"siete");
    assert_eq!(read(&env.dest.join("INITECH").join("2026-11").join("INITECH_20261115").join("h.txt")), b"oculto");
    assert_eq!(read(&env.dest.join("LEGACY").join("2026-11").join("LEGACY_20261110").join(".gitignore")), GITIGNORE);
    assert_eq!(read(&env.dest.join("PLANO").join("2026-11").join("PLANO_20261105").join(".gitignore")), GITIGNORE);
}

#[test]
fn merged_layout_combines_all_formats_in_one_folder() {
    let env = Env::new();
    let zip = env.zip("A.zip", &[("zip.txt", b"1")]);
    let sz = env.sevenz("B.7z", &[("sz.txt", b"2")], None);
    let rar = env.rar("C.rar", RAR_VERSION);
    let mut cfg = env.cfg();
    cfg.layout = Layout::Merged;
    let fin = run(&[&zip, &sz, &rar], cfg, &[]);
    assert!(fin.results.iter().all(|r| r.status == "done"));
    assert_eq!(count_files(&env.dest), 3);
    assert!(env.dest.join("zip.txt").exists() && env.dest.join("sz.txt").exists() && env.dest.join("VERSION").exists());
}

#[test]
fn pending_password_in_7z_and_rar_does_not_block_the_rest_and_retry_works() {
    let env = Env::new();
    let plain = env.zip("PLANO.zip", &[("p.txt", b"p")]);
    let sz = env.sevenz("S.7z", &[("s.txt", b"s")], Some(("pw", true)));
    let rar = env.rar("R.rar", RAR_CRYPTED);
    let first = run(&[&plain, &sz, &rar], env.cfg(), &[]);
    assert_eq!(status(&first, &plain), "done");
    assert_eq!(status(&first, &sz), "needs-password");
    assert_eq!(status(&first, &rar), "needs-password");

    let retry = run(&[&sz, &rar], env.cfg(), &[(&sz, "pw"), (&rar, "unrar")]);
    assert_eq!(status(&retry, &sz), "done");
    assert_eq!(status(&retry, &rar), "done");
    assert_eq!(count_files(&env.dest), 3, "sin copias duplicadas");
}

#[test]
fn originals_keep_their_extension_when_moved_to_procesados() {
    let env = Env::new();
    let sz = env.sevenz("DATOS.7z", &[("a.txt", b"a")], None);
    let rar = env.rar("DATOS.rar", RAR_PLAIN);
    let mut cfg = env.cfg();
    cfg.move_originals = true;
    let fin = run(&[&sz, &rar], cfg.clone(), &[]);
    assert!(fin.results.iter().all(|r| r.status == "done"));
    assert!(env.src.join("procesados").join("DATOS.7z").exists() && env.src.join("procesados").join("DATOS.rar").exists());
    assert!(!sz.exists() && !rar.exists());

    // Un segundo archivo con el mismo nombre no pisa al anterior y conserva su extensión.
    let again = env.sevenz("DATOS.7z", &[("a.txt", b"nuevo")], None);
    run(&[&again], cfg, &[]);
    assert!(env.src.join("procesados").join("DATOS (1).7z").exists());
}

#[test]
fn folders_are_scanned_for_zip_7z_and_rar_only() {
    let env = Env::new();
    let nested = env.src.join("a").join("b");
    fs::create_dir_all(&nested).expect("dirs");
    fs::write(env.src.join("uno.ZIP"), b"x").unwrap();
    fs::write(env.src.join("a").join("dos.7z"), b"x").unwrap();
    fs::write(nested.join("tres.RAR"), b"x").unwrap();
    fs::write(nested.join("nota.txt"), b"x").unwrap();
    fs::write(nested.join("cuatro.tar"), b"x").unwrap();
    let found = expand_paths(&[s(&env.src)]);
    let names: Vec<String> = found.iter().map(|p| Path::new(p).file_name().unwrap().to_string_lossy().into_owned()).collect();
    assert_eq!(names.len(), 3, "{names:?}");
    for n in ["uno.ZIP", "dos.7z", "tres.RAR"] {
        assert!(names.contains(&n.to_string()), "{n} en {names:?}");
    }
}

#[test]
fn the_real_format_wins_over_a_wrong_extension() {
    let env = Env::new();
    let sz = env.sevenz("real.7z", &[("a.txt", b"siete")], None);
    let disguised_7z = env.src.join("parece_zip.zip");
    fs::copy(&sz, &disguised_7z).expect("copiar");
    let disguised_rar = env.src.join("parece_7z.7z");
    fs::write(&disguised_rar, RAR_PLAIN).expect("rar");
    let fin = run(&[&disguised_7z, &disguised_rar], env.cfg(), &[]);
    assert_eq!(status(&fin, &disguised_7z), "done");
    assert_eq!(status(&fin, &disguised_rar), "done");
    assert_eq!(read(&env.dest.join("parece_zip").join("a.txt")), b"siete");
    assert_eq!(read(&env.dest.join("parece_7z").join(".gitignore")), GITIGNORE);
}
