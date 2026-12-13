//! Pruebas de extremo a extremo del motor: zips reales en disco, el mismo flujo de lote que usa la app
//! (`batch::run_batch`) y verificación del resultado en el sistema de archivos.
use descompresor_zip_lib::batch::{expand_paths, run_batch, run_batch_with};
use descompresor_zip_lib::extract::inspect;
use descompresor_zip_lib::models::{Conflict, ExtractRequest, Finished, JobConfig, Layout, Progress, Rule};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tempfile::TempDir;
use zip::write::SimpleFileOptions;
use zip::{AesMode, ZipWriter};

// ───────────── Utilidades ─────────────

struct Env {
    _tmp: TempDir,
    root: PathBuf,
    src: PathBuf,
    dest: PathBuf,
}

impl Env {
    fn new() -> Self {
        let tmp = TempDir::new().expect("tmp");
        let root = tmp.path().to_path_buf();
        let (src, dest) = (root.join("descargas"), root.join("destino"));
        fs::create_dir_all(&src).expect("src");
        fs::create_dir_all(&dest).expect("dest");
        Env { _tmp: tmp, root, src, dest }
    }

    fn zip(&self, name: &str, entries: &[(&str, &[u8])]) -> PathBuf {
        self.zip_in(&self.src, name, entries, None)
    }

    fn zip_pw(&self, name: &str, entries: &[(&str, &[u8])], pw: &str) -> PathBuf {
        self.zip_in(&self.src, name, entries, Some(pw))
    }

    fn zip_in(&self, dir: &Path, name: &str, entries: &[(&str, &[u8])], pw: Option<&str>) -> PathBuf {
        fs::create_dir_all(dir).expect("dir");
        let path = dir.join(name);
        let mut w = ZipWriter::new(File::create(&path).expect("crear zip"));
        let mut opts = SimpleFileOptions::default();
        if let Some(pw) = pw {
            opts = opts.with_aes_encryption(AesMode::Aes256, pw);
        }
        for (entry, data) in entries {
            if entry.ends_with('/') {
                w.add_directory(*entry, SimpleFileOptions::default()).expect("dir entry");
            } else {
                w.start_file(*entry, opts).expect("start_file");
                w.write_all(data).expect("write");
            }
        }
        w.finish().expect("finish");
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

fn rule(name: &str, pattern: &str, folder: &str) -> Rule {
    Rule { id: name.into(), name: name.into(), pattern: pattern.into(), folder: folder.into() }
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

fn run(req: &ExtractRequest) -> (Finished, Vec<Progress>) {
    let cancel = AtomicBool::new(false);
    run_with_cancel(req, &cancel, |_| {})
}

fn run_with_cancel(req: &ExtractRequest, cancel: &AtomicBool, mut hook: impl FnMut(&Progress)) -> (Finished, Vec<Progress>) {
    let mut events = Vec::new();
    let finished = run_batch(req, cancel, &mut |p| {
        hook(&p);
        events.push(p);
    });
    (finished, events)
}

fn status_of<'a>(f: &'a Finished, zip: &Path) -> &'a str {
    f.results.iter().find(|r| r.path == s(zip)).map(|r| r.status).expect("resultado del zip")
}

fn read(p: &Path) -> Vec<u8> {
    fs::read(p).unwrap_or_else(|e| panic!("no se pudo leer {}: {e}", p.display()))
}

/// Datos pseudoaleatorios deterministas, para comprobar integridad byte a byte.
fn noise(len: usize, seed: u64) -> Vec<u8> {
    let mut x = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
    (0..len)
        .map(|_| {
            x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (x >> 33) as u8
        })
        .collect()
}

// ───────────── Varios zips y estructura ─────────────

#[test]
fn several_zips_each_in_their_own_folder() {
    let env = Env::new();
    let a = env.zip("uno.zip", &[("a.txt", b"A"), ("sub/b.txt", b"B")]);
    let b = env.zip("dos.zip", &[("c.txt", b"C")]);
    let c = env.zip("tres.zip", &[("d/e/f.txt", b"F")]);
    let (fin, _) = run(&request(&[&a, &b, &c], env.cfg(), &[]));

    assert!(fin.results.iter().all(|r| r.status == "done"));
    assert_eq!(fin.results.iter().map(|r| r.files).sum::<u64>(), 4);
    assert_eq!(read(&env.dest.join("uno/sub/b.txt")), b"B");
    assert_eq!(read(&env.dest.join("dos/c.txt")), b"C");
    assert_eq!(read(&env.dest.join("tres/d/e/f.txt")), b"F");
    assert!(!fin.cancelled);
}

#[test]
fn merged_layout_puts_everything_in_one_folder() {
    let env = Env::new();
    let a = env.zip("uno.zip", &[("a.txt", b"A")]);
    let b = env.zip("dos.zip", &[("b.txt", b"B")]);
    let mut cfg = env.cfg();
    cfg.layout = Layout::Merged;
    run(&request(&[&a, &b], cfg, &[]));
    assert_eq!(read(&env.dest.join("a.txt")), b"A");
    assert_eq!(read(&env.dest.join("b.txt")), b"B");
    assert!(!env.dest.join("uno").exists());
}

#[test]
fn directory_entries_and_empty_zip() {
    let env = Env::new();
    let a = env.zip("carpetas.zip", &[("vacia/", b""), ("con/archivo.txt", b"x")]);
    let empty = env.zip("vacio.zip", &[]);
    let (fin, _) = run(&request(&[&a, &empty], env.cfg(), &[]));
    assert_eq!(status_of(&fin, &a), "done");
    assert_eq!(status_of(&fin, &empty), "done");
    assert!(env.dest.join("carpetas/vacia").is_dir());
    assert_eq!(fin.results[1].files, 0);
}

#[test]
fn same_zip_twice_keeps_both_copies_with_rename() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let (fin, _) = run(&request(&[&a, &a], env.cfg(), &[]));
    assert!(fin.results.iter().all(|r| r.status == "done"));
    assert_eq!(read(&env.dest.join("a/x.txt")), b"1");
    assert_eq!(read(&env.dest.join("a/x (1).txt")), b"1");
}

// ───────────── Carpeta de lote ─────────────

#[test]
fn batch_folder_default_name_has_today_date() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.batch_folder = true;
    let (fin, _) = run(&request(&[&a], cfg, &[]));
    let name = Path::new(&fin.batch_root).file_name().expect("nombre").to_string_lossy().into_owned();
    assert!(name.starts_with("Lote_") && name.len() == "Lote_2026-01-01".len(), "nombre: {name}");
    assert!(Path::new(&fin.batch_root).join("a/x.txt").exists());
}

#[test]
fn batch_folder_custom_name_is_sanitized() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.batch_folder = true;
    cfg.batch_name = Some("Cierre: mes/12 ?".into());
    let (fin, _) = run(&request(&[&a], cfg, &[]));
    let root = PathBuf::from(&fin.batch_root);
    assert_eq!(root.parent(), Some(env.dest.as_path()), "no debe crear subniveles");
    assert!(root.join("a/x.txt").exists());
}

#[test]
fn blank_batch_name_falls_back_to_default() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.batch_folder = true;
    cfg.batch_name = Some("   ".into());
    let (fin, _) = run(&request(&[&a], cfg, &[]));
    assert!(Path::new(&fin.batch_root).file_name().expect("n").to_string_lossy().starts_with("Lote_"));
}

#[test]
fn without_batch_folder_root_is_destination() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let (fin, _) = run(&request(&[&a], env.cfg(), &[]));
    assert_eq!(PathBuf::from(fin.batch_root), env.dest);
}

// ───────────── Reglas de etiquetado ─────────────

fn client_rules() -> Vec<Rule> {
    vec![
        rule("Cliente y mes", r"^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})", "{cliente}/{anio}-{mes}"),
        rule("Facturas", "factura", "Facturas"),
    ]
}

#[test]
fn rules_classify_by_client_and_month() {
    let env = Env::new();
    let a = env.zip("ACME_20261207.zip", &[("r.txt", b"1")]);
    let b = env.zip("GLOBEX_20261105.zip", &[("r.txt", b"2")]);
    let c = env.zip("factura_diciembre.zip", &[("r.txt", b"3")]);
    let d = env.zip("varios.zip", &[("r.txt", b"4")]);
    let mut cfg = env.cfg();
    cfg.rules = client_rules();
    run(&request(&[&a, &b, &c, &d], cfg, &[]));

    assert_eq!(read(&env.dest.join("ACME/2026-12/ACME_20261207/r.txt")), b"1");
    assert_eq!(read(&env.dest.join("GLOBEX/2026-11/GLOBEX_20261105/r.txt")), b"2");
    assert_eq!(read(&env.dest.join("Facturas/factura_diciembre/r.txt")), b"3");
    assert_eq!(read(&env.dest.join("Sin clasificar/varios/r.txt")), b"4");
}

#[test]
fn rules_are_case_insensitive_and_first_match_wins() {
    let env = Env::new();
    let a = env.zip("FACTURA_ACME_20261207.zip", &[("r.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.rules = vec![rule("Primera", "factura", "Primera"), rule("Segunda", "acme", "Segunda")];
    run(&request(&[&a], cfg, &[]));
    assert!(env.dest.join("Primera/FACTURA_ACME_20261207/r.txt").exists());
    assert!(!env.dest.join("Segunda").exists());
}

#[test]
fn invalid_rule_is_ignored_and_next_one_applies() {
    let env = Env::new();
    let a = env.zip("ACME_1.zip", &[("r.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.rules = vec![rule("Rota", "([", "Rota"), rule("Buena", "ACME", "Clientes")];
    run(&request(&[&a], cfg, &[]));
    assert!(env.dest.join("Clientes/ACME_1/r.txt").exists());
}

#[test]
fn rules_work_in_merged_layout_too() {
    let env = Env::new();
    let a = env.zip("ACME_20261207.zip", &[("r.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.layout = Layout::Merged;
    cfg.rules = client_rules();
    run(&request(&[&a], cfg, &[]));
    assert!(env.dest.join("ACME/2026-12/r.txt").exists());
}

#[test]
fn dangerous_rule_folders_cannot_escape_the_destination() {
    let env = Env::new();
    let a = env.zip("x_1.zip", &[("r.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.rules = vec![rule("Escape", "x", "../../fuera/CON/..")];
    let (fin, _) = run(&request(&[&a], cfg, &[]));
    assert_eq!(status_of(&fin, &a), "done");
    // Nada fuera de «destino» ni de «descargas».
    let mut top: Vec<String> = fs::read_dir(&env.root).expect("ls").flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    top.sort();
    assert_eq!(top, vec!["descargas", "destino"]);
}

#[test]
fn today_placeholders_render_current_date() {
    let env = Env::new();
    let a = env.zip("doc.zip", &[("r.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.rules = vec![rule("Hoy", "doc", "{anio}/{mes}/{zip}")];
    let (fin, _) = run(&request(&[&a], cfg, &[]));
    let out = PathBuf::from(fin.results[0].out_dir.clone().expect("out"));
    let rel = out.strip_prefix(&env.dest).expect("dentro del destino");
    let parts: Vec<_> = rel.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    assert_eq!(parts.len(), 4, "anio/mes/zip/zip: {parts:?}");
    assert_eq!(parts[0].len(), 4);
    assert_eq!(parts[2], "doc");
}

// ───────────── Contraseñas ─────────────

#[test]
fn encrypted_zip_needs_then_accepts_password() {
    let env = Env::new();
    let a = env.zip_pw("secreto.zip", &[("a.txt", b"hola"), ("b/c.txt", b"mundo")], "clave123");

    let (fin, _) = run(&request(&[&a], env.cfg(), &[]));
    assert_eq!(status_of(&fin, &a), "needs-password");
    assert!(!env.dest.join("secreto").exists(), "no debe escribir sin contraseña");

    let (fin, _) = run(&request(&[&a], env.cfg(), &[(&a, "clave123")]));
    assert_eq!(status_of(&fin, &a), "done");
    assert_eq!(read(&env.dest.join("secreto/b/c.txt")), b"mundo");
}

#[test]
fn wrong_password_writes_nothing_and_is_reported() {
    let env = Env::new();
    let a = env.zip_pw("secreto.zip", &[("a.txt", b"hola")], "buena");
    let (fin, _) = run(&request(&[&a], env.cfg(), &[(&a, "mala")]));
    assert_eq!(status_of(&fin, &a), "wrong-password");
    assert!(!env.dest.join("secreto").exists());
}

#[test]
fn empty_password_counts_as_missing() {
    let env = Env::new();
    let a = env.zip_pw("secreto.zip", &[("a.txt", b"hola")], "buena");
    let (fin, _) = run(&request(&[&a], env.cfg(), &[(&a, "")]));
    assert_eq!(status_of(&fin, &a), "needs-password");
}

#[test]
fn passwords_are_per_zip_and_unicode_works() {
    let env = Env::new();
    let a = env.zip_pw("a.zip", &[("a.txt", b"A")], "ñandú-€");
    let b = env.zip_pw("b.zip", &[("b.txt", b"B")], "otra");
    let (fin, _) = run(&request(&[&a, &b], env.cfg(), &[(&a, "ñandú-€"), (&b, "otra")]));
    assert!(fin.results.iter().all(|r| r.status == "done"));
    // Una contraseña ajena no sirve.
    let c = env.zip_pw("c.zip", &[("c.txt", b"C")], "propia");
    let (fin, _) = run(&request(&[&c], env.cfg(), &[(&c, "otra")]));
    assert_eq!(status_of(&fin, &c), "wrong-password");
}

#[test]
fn mixed_batch_pending_password_does_not_block_the_rest_and_retry_succeeds() {
    let env = Env::new();
    let ok1 = env.zip("ok1.zip", &[("a.txt", b"1")]);
    let locked = env.zip_pw("cifrado.zip", &[("s.txt", b"2")], "pw");
    let ok2 = env.zip("ok2.zip", &[("b.txt", b"3")]);
    let items = [ok1.as_path(), locked.as_path(), ok2.as_path()];
    let (fin, _) = run(&request(&items, env.cfg(), &[]));
    assert_eq!(status_of(&fin, &ok1), "done");
    assert_eq!(status_of(&fin, &locked), "needs-password");
    assert_eq!(status_of(&fin, &ok2), "done");

    // Reintento solo del pendiente, ahora con contraseña.
    let (retry, _) = run(&request(&[&locked], env.cfg(), &[(&locked, "pw")]));
    assert_eq!(status_of(&retry, &locked), "done");
    assert_eq!(read(&env.dest.join("cifrado/s.txt")), b"2");
}

// ───────────── Archivos problemáticos ─────────────

#[test]
fn corrupt_and_missing_files_fail_individually_and_batch_continues() {
    let env = Env::new();
    let good1 = env.zip("bueno1.zip", &[("a.txt", b"1")]);
    let corrupt = env.src.join("roto.zip");
    fs::write(&corrupt, b"esto no es un zip").expect("roto");
    let empty_file = env.src.join("cero.zip");
    File::create(&empty_file).expect("cero");
    let missing = env.src.join("fantasma.zip");
    let truncated = {
        let full = env.zip("completo.zip", &[("a.txt", &noise(5000, 1))]);
        let bytes = read(&full);
        let t = env.src.join("truncado.zip");
        fs::write(&t, &bytes[..bytes.len() / 2]).expect("trunc");
        t
    };
    let good2 = env.zip("bueno2.zip", &[("b.txt", b"2")]);

    let items = [good1.as_path(), corrupt.as_path(), empty_file.as_path(), missing.as_path(), truncated.as_path(), good2.as_path()];
    let (fin, _) = run(&request(&items, env.cfg(), &[]));
    assert_eq!(status_of(&fin, &good1), "done");
    assert_eq!(status_of(&fin, &corrupt), "error");
    assert_eq!(status_of(&fin, &empty_file), "error");
    assert_eq!(status_of(&fin, &missing), "error");
    assert_eq!(status_of(&fin, &truncated), "error");
    assert_eq!(status_of(&fin, &good2), "done");
    assert!(fin.results.iter().filter(|r| r.status == "error").all(|r| r.message.is_some()));
    assert!(!env.dest.join("roto").exists(), "un zip dañado no deja carpetas vacías");
}

#[test]
fn zip_slip_entries_never_escape() {
    let env = Env::new();
    let evil = env.zip("evil.zip", &[("../evil.txt", b"x"), ("../../evil2.txt", b"x"), ("ok.txt", b"y")]);
    let (fin, _) = run(&request(&[&evil], env.cfg(), &[]));
    let r = &fin.results[0];
    assert_eq!(r.status, "done");
    assert_eq!(r.files, 1);
    assert!(r.skipped >= 2);
    assert!(r.message.as_deref().unwrap_or("").contains("omitidas"));
    assert!(env.dest.join("evil/ok.txt").exists());
    let mut top: Vec<String> = fs::read_dir(&env.root).expect("ls").flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    top.sort();
    assert_eq!(top, vec!["descargas", "destino"], "nada se escribió fuera del destino");
    assert!(!env.dest.join("evil.txt").exists());
}

#[test]
fn unicode_and_spaces_in_names() {
    let env = Env::new();
    let a = env.zip("Facturación ñandú (1).zip", &[("Información/Año 2026/reporte final.txt", "contenido ✓".as_bytes())]);
    let (fin, _) = run(&request(&[&a], env.cfg(), &[]));
    assert_eq!(status_of(&fin, &a), "done");
    assert_eq!(read(&env.dest.join("Facturación ñandú (1)/Información/Año 2026/reporte final.txt")), "contenido ✓".as_bytes());
}

#[test]
fn large_and_many_files_keep_integrity() {
    let env = Env::new();
    let big = noise(3 * 1024 * 1024, 42);
    let many: Vec<(String, Vec<u8>)> = (0..400).map(|i| (format!("lote/f{i:03}.bin"), noise(100 + i, i as u64))).collect();
    let mut entries: Vec<(&str, &[u8])> = many.iter().map(|(n, d)| (n.as_str(), d.as_slice())).collect();
    entries.push(("grande.bin", &big));
    let a = env.zip("masivo.zip", &entries);

    let (fin, events) = run(&request(&[&a], env.cfg(), &[]));
    assert_eq!(fin.results[0].files, 401);
    assert_eq!(read(&env.dest.join("masivo/grande.bin")), big);
    for (name, data) in &many {
        assert_eq!(&read(&env.dest.join("masivo").join(name)), data, "{name}");
    }
    let last = events.last().expect("eventos");
    assert_eq!((last.status, last.done_files, last.total_files), ("done", 401, 401));
}

#[test]
fn destination_that_is_a_file_fails_cleanly() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let blocker = env.root.join("bloqueo");
    fs::write(&blocker, b"soy un archivo").expect("bloqueo");
    let mut cfg = env.cfg();
    cfg.destination = s(&blocker);
    let (fin, _) = run(&request(&[&a], cfg, &[]));
    assert_eq!(status_of(&fin, &a), "error");
}

// ───────────── Conflictos entre zips ─────────────

fn conflicting_pair(env: &Env) -> (PathBuf, PathBuf) {
    (env.zip("a.zip", &[("dato.txt", b"primero")]), env.zip("b.zip", &[("dato.txt", b"segundo")]))
}

#[test]
fn merged_conflict_rename_keeps_both() {
    let env = Env::new();
    let (a, b) = conflicting_pair(&env);
    let mut cfg = env.cfg();
    cfg.layout = Layout::Merged;
    cfg.conflict = Conflict::Rename;
    run(&request(&[&a, &b], cfg, &[]));
    assert_eq!(read(&env.dest.join("dato.txt")), b"primero");
    assert_eq!(read(&env.dest.join("dato (1).txt")), b"segundo");
}

#[test]
fn merged_conflict_skip_keeps_first_and_reports() {
    let env = Env::new();
    let (a, b) = conflicting_pair(&env);
    let mut cfg = env.cfg();
    cfg.layout = Layout::Merged;
    cfg.conflict = Conflict::Skip;
    let (fin, _) = run(&request(&[&a, &b], cfg, &[]));
    assert_eq!(read(&env.dest.join("dato.txt")), b"primero");
    assert!(!env.dest.join("dato (1).txt").exists());
    assert_eq!(fin.results[1].skipped, 1);
    assert_eq!(fin.results[1].files, 0);
}

#[test]
fn merged_conflict_overwrite_keeps_last() {
    let env = Env::new();
    let (a, b) = conflicting_pair(&env);
    let mut cfg = env.cfg();
    cfg.layout = Layout::Merged;
    cfg.conflict = Conflict::Overwrite;
    run(&request(&[&a, &b], cfg, &[]));
    assert_eq!(read(&env.dest.join("dato.txt")), b"segundo");
}

#[test]
fn rerunning_the_same_batch_respects_policy_on_existing_output() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"nuevo")]);
    fs::create_dir_all(env.dest.join("a")).expect("mkdir");
    fs::write(env.dest.join("a/x.txt"), b"viejo").expect("previo");

    let mut cfg = env.cfg();
    cfg.conflict = Conflict::Skip;
    run(&request(&[&a], cfg, &[]));
    assert_eq!(read(&env.dest.join("a/x.txt")), b"viejo");

    let mut cfg = env.cfg();
    cfg.conflict = Conflict::Overwrite;
    run(&request(&[&a], cfg, &[]));
    assert_eq!(read(&env.dest.join("a/x.txt")), b"nuevo");

    let mut cfg = env.cfg();
    cfg.conflict = Conflict::Rename;
    run(&request(&[&a], cfg, &[]));
    assert_eq!(read(&env.dest.join("a/x (1).txt")), b"nuevo");
}

#[test]
fn same_name_from_different_folders_merges_with_rename() {
    let env = Env::new();
    let a = env.zip_in(&env.src.join("enero"), "reporte.zip", &[("r.txt", b"ene")], None);
    let b = env.zip_in(&env.src.join("febrero"), "reporte.zip", &[("r.txt", b"feb")], None);
    run(&request(&[&a, &b], env.cfg(), &[]));
    assert_eq!(read(&env.dest.join("reporte/r.txt")), b"ene");
    assert_eq!(read(&env.dest.join("reporte/r (1).txt")), b"feb");
}

// ───────────── Mover originales ─────────────

#[test]
fn originals_move_to_procesados_only_when_done() {
    let env = Env::new();
    let ok = env.zip("ok.zip", &[("a.txt", b"1")]);
    let locked = env.zip_pw("cifrado.zip", &[("b.txt", b"2")], "pw");
    let corrupt = env.src.join("roto.zip");
    fs::write(&corrupt, b"basura").expect("roto");
    let mut cfg = env.cfg();
    cfg.move_originals = true;
    run(&request(&[&ok, &locked, &corrupt], cfg, &[]));

    assert!(!ok.exists());
    assert!(env.src.join("procesados/ok.zip").exists());
    assert!(locked.exists(), "los pendientes se quedan para reintentar");
    assert!(corrupt.exists(), "los dañados no se tocan");
}

#[test]
fn move_original_never_overwrites_existing_processed_copy() {
    let env = Env::new();
    fs::create_dir_all(env.src.join("procesados")).expect("procesados");
    fs::write(env.src.join("procesados/a.zip"), b"anterior").expect("previo");
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let mut cfg = env.cfg();
    cfg.move_originals = true;
    run(&request(&[&a], cfg, &[]));
    assert_eq!(read(&env.src.join("procesados/a.zip")), b"anterior");
    assert!(env.src.join("procesados/a (1).zip").exists());
}

#[test]
fn original_is_kept_when_flag_is_off() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    run(&request(&[&a], env.cfg(), &[]));
    assert!(a.exists());
    assert!(!env.src.join("procesados").exists());
}

// ───────────── Cancelación y progreso ─────────────

#[test]
fn cancel_before_start_cancels_everything_and_writes_nothing() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let b = env.zip("b.zip", &[("y.txt", b"2")]);
    let cancel = AtomicBool::new(true);
    let (fin, events) = run_with_cancel(&request(&[&a, &b], env.cfg(), &[]), &cancel, |_| {});
    assert!(fin.cancelled);
    assert!(fin.results.iter().all(|r| r.status == "cancelled"));
    assert!(events.iter().all(|e| e.status == "cancelled"));
    assert_eq!(fs::read_dir(&env.dest).expect("ls").count(), 0);
}

#[test]
fn cancel_between_zips_keeps_finished_ones_and_cancels_the_rest() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("x.txt", b"1")]);
    let b = env.zip("b.zip", &[("y.txt", b"2")]);
    let c = env.zip("c.zip", &[("z.txt", b"3")]);
    let cancel = AtomicBool::new(false);
    let (fin, _) = run_with_cancel(&request(&[&a, &b, &c], env.cfg(), &[]), &cancel, |p| {
        if p.status == "done" && p.index == 0 {
            cancel.store(true, Ordering::SeqCst);
        }
    });
    assert!(fin.cancelled);
    assert_eq!(status_of(&fin, &a), "done");
    assert_eq!(status_of(&fin, &b), "cancelled");
    assert_eq!(status_of(&fin, &c), "cancelled");
    assert!(env.dest.join("a/x.txt").exists());
    assert!(!env.dest.join("b").exists());
}

#[test]
fn cancel_in_the_middle_of_a_zip_stops_it() {
    let env = Env::new();
    let big = noise(4 * 1024 * 1024, 7);
    let a = env.zip("grande.zip", &[("1.bin", &big), ("2.bin", &big), ("3.bin", &big)]);
    let b = env.zip("otro.zip", &[("y.txt", b"2")]);
    let cancel = AtomicBool::new(false);
    // El primer evento «running» se emite siempre al empezar el zip (el resto va limitado a 80 ms),
    // así que cancelar ahí es determinista: la extracción ya está en curso pero aún no escribió nada.
    let (fin, _) = run_with_cancel(&request(&[&a, &b], env.cfg(), &[]), &cancel, |p| {
        if p.status == "running" && p.index == 0 {
            cancel.store(true, Ordering::SeqCst);
        }
    });
    assert!(fin.cancelled);
    assert_eq!(status_of(&fin, &a), "cancelled");
    assert_eq!(status_of(&fin, &b), "cancelled");
    assert_eq!(fin.results.iter().map(|r| r.files).sum::<u64>(), 0);
}

#[test]
fn progress_events_are_ordered_and_complete() {
    let env = Env::new();
    let a = env.zip("a.zip", &[("1.txt", b"1"), ("2.txt", b"2"), ("3.txt", b"3")]);
    let b = env.zip("b.zip", &[("4.txt", b"4")]);
    let (_, events) = run(&request(&[&a, &b], env.cfg(), &[]));

    for index in 0..2usize {
        let mine: Vec<&Progress> = events.iter().filter(|e| e.index == index).collect();
        let first = mine.first().expect("primer evento");
        assert_eq!((first.status, first.done_files), ("running", 0));
        let last = mine.last().expect("último evento");
        assert_eq!(last.status, "done");
        assert_eq!(last.done_files, last.total_files);
        assert!(mine.windows(2).all(|w| w[0].done_files <= w[1].done_files), "el avance nunca retrocede");
    }
    // Los zips se procesan en orden: ningún evento del segundo antes de terminar el primero.
    let first_of_second = events.iter().position(|e| e.index == 1).expect("segundo");
    let done_of_first = events.iter().position(|e| e.index == 0 && e.status == "done").expect("primero");
    assert!(done_of_first < first_of_second);
}

// ───────────── Expandir carpetas y vista previa ─────────────

#[test]
fn expand_finds_nested_zips_ignores_others_and_dedupes() {
    let env = Env::new();
    let a = env.zip_in(&env.src.join("a"), "uno.zip", &[("x", b"1")], None);
    let b = env.zip_in(&env.src.join("a/b/c"), "DOS.ZIP", &[("x", b"1")], None);
    fs::write(env.src.join("a/notas.txt"), b"no soy zip").expect("txt");
    fs::write(env.src.join("a/falso.zip.bak"), b"tampoco").expect("bak");

    let found = expand_paths(&[s(&env.src), s(&a), s(&env.src.join("a"))]);
    assert_eq!(found.len(), 2, "{found:?}");
    // Se compara por componentes: en Windows `a/b` y `a\b` son la misma ruta.
    let has = |p: &Path| found.iter().any(|f| Path::new(f) == p);
    assert!(has(&a) && has(&b), "{found:?}");
}

#[test]
fn expand_respects_depth_limit_and_accepts_direct_files() {
    let env = Env::new();
    let mut deep = env.src.clone();
    for i in 0..10 {
        deep = deep.join(format!("n{i}"));
    }
    let too_deep = env.zip_in(&deep, "hondo.zip", &[("x", b"1")], None);
    let near = env.zip_in(&env.src.join("n0"), "cerca.zip", &[("x", b"1")], None);
    let found = expand_paths(&[s(&env.src)]);
    let has = |p: &Path| found.iter().any(|f| Path::new(f) == p);
    assert!(has(&near));
    assert!(!has(&too_deep));
    assert_eq!(expand_paths(&[s(&too_deep)]).len(), 1, "un archivo directo siempre se acepta");
}

#[test]
fn preview_reports_counts_encryption_errors_and_matches_real_destination() {
    let env = Env::new();
    let plain = env.zip("ACME_20261207.zip", &[("a.txt", b"hola"), ("d/b.txt", b"mundo!"), ("vacia/", b"")]);
    let locked = env.zip_pw("secreto.zip", &[("s.txt", b"x")], "pw");
    let corrupt = env.src.join("roto.zip");
    fs::write(&corrupt, b"nada").expect("roto");
    let mut cfg = env.cfg();
    cfg.batch_folder = true;
    cfg.rules = client_rules();

    let p = inspect(&s(&plain), &cfg);
    assert_eq!((p.entries, p.uncompressed_bytes, p.encrypted), (2, 10, false));
    assert_eq!(p.label.replace('\\', "/"), "ACME/2026-12");
    assert_eq!(p.rule.as_deref(), Some("Cliente y mes"));
    assert!(p.error.is_none());

    assert!(inspect(&s(&locked), &cfg).encrypted);
    assert!(inspect(&s(&corrupt), &cfg).error.is_some());

    // La carpeta que promete la vista previa es la misma donde termina el contenido.
    let (fin, _) = run(&request(&[&plain], cfg, &[]));
    assert_eq!(fin.results[0].out_dir.as_deref(), Some(p.out_dir.as_str()));
    assert!(Path::new(&p.out_dir).join("a.txt").exists());
}

// ───────────── Matriz de configuraciones ─────────────

#[test]
fn full_configuration_matrix_keeps_invariants() {
    let layouts = [Layout::PerZip, Layout::Merged];
    let conflicts = [Conflict::Rename, Conflict::Skip, Conflict::Overwrite];
    let mut combos = 0;

    for &layout in &layouts {
        for batch_folder in [false, true] {
            for &conflict in &conflicts {
                for move_originals in [false, true] {
                    for with_rules in [false, true] {
                        let env = Env::new();
                        let a = env.zip("ACME_20261207.zip", &[("a.txt", b"A"), ("sub/b.txt", b"B")]);
                        let b = env.zip("GLOBEX_20261105.zip", &[("c.txt", b"C")]);
                        let c = env.zip_pw("cifrado_20260101.zip", &[("d.txt", b"D")], "pw");
                        let mut cfg = env.cfg();
                        cfg.layout = layout;
                        cfg.batch_folder = batch_folder;
                        cfg.batch_name = batch_folder.then(|| "MiLote".to_string());
                        cfg.conflict = conflict;
                        cfg.move_originals = move_originals;
                        if with_rules {
                            cfg.rules = client_rules();
                        }
                        let label = format!("{layout:?}/{batch_folder}/{conflict:?}/{move_originals}/{with_rules}");

                        let (fin, _) = run(&request(&[&a, &b, &c], cfg.clone(), &[(&c, "pw")]));
                        assert!(fin.results.iter().all(|r| r.status == "done"), "{label}: {:?}", fin.results.iter().map(|r| r.status).collect::<Vec<_>>());
                        assert_eq!(fin.results.iter().map(|r| r.files).sum::<u64>(), 4, "{label}");

                        let root = PathBuf::from(&fin.batch_root);
                        assert_eq!(root == env.dest, !batch_folder, "{label}");
                        for r in &fin.results {
                            let out = PathBuf::from(r.out_dir.clone().expect("out_dir"));
                            assert!(out.starts_with(&root) && out.is_dir(), "{label}: {}", out.display());
                        }
                        for (zip, moved) in [(&a, move_originals), (&b, move_originals), (&c, move_originals)] {
                            assert_eq!(!zip.exists(), moved, "{label}: original {}", zip.display());
                        }
                        combos += 1;
                    }
                }
            }
        }
    }
    assert_eq!(combos, 48);
}

// ───────────── Lote de práctica de la bienvenida ─────────────

#[test]
fn sample_zips_run_end_to_end_and_only_one_needs_a_password() {
    let env = Env::new();
    let set = descompresor_zip_lib::sample::create(&env.root.join("ejemplo")).expect("crear ejemplos");
    assert_eq!(set.paths.len(), 3);
    let items: Vec<PathBuf> = set.paths.iter().map(PathBuf::from).collect();
    let refs: Vec<&Path> = items.iter().map(|p| p.as_path()).collect();

    let (first, _) = run(&request(&refs, env.cfg(), &[]));
    let waiting: Vec<_> = first.results.iter().filter(|r| r.status == "needs-password").collect();
    assert_eq!(waiting.len(), 1, "solo el cifrado pide contraseña");
    assert!(waiting[0].path.ends_with(&set.encrypted));

    let encrypted = items.iter().find(|p| p.ends_with(&set.encrypted)).expect("zip cifrado");
    let (second, _) = run(&request(&refs, env.cfg(), &[(encrypted.as_path(), set.password.as_str())]));
    assert!(second.results.iter().all(|r| r.status == "done"), "con la contraseña todo se extrae");
    assert_eq!(second.results.iter().map(|r| r.files).sum::<u64>(), 5 + 4 + 3);
}

// ───────────── Espacio libre en disco ─────────────

/// Corre el lote con un espacio libre simulado por zip: el cierre recibe la carpeta de destino y devuelve lo libre.
fn run_with_free(req: &ExtractRequest, free: impl Fn(&Path) -> Option<u64>) -> Finished {
    let cancel = AtomicBool::new(false);
    run_batch_with(req, &cancel, &mut |_| {}, &free)
}

#[test]
fn a_zip_that_does_not_fit_fails_before_writing_anything_and_the_next_one_still_runs() {
    let env = Env::new();
    let grande = env.zip("grande.zip", &[("a.bin", &[7u8; 5000])]);
    let chico = env.zip("chico.zip", &[("b.txt", b"hola")]);
    let req = request(&[&grande, &chico], env.cfg(), &[]);

    // Caben 100 bytes: el grande (5000) no entra, el chico (4) sí.
    let f = run_with_free(&req, |_| Some(100));

    assert_eq!(status_of(&f, &grande), "error");
    let aviso = f.results.iter().find(|r| r.path == s(&grande)).and_then(|r| r.message.clone()).expect("aviso");
    assert!(aviso.contains("Espacio insuficiente"), "{aviso}");
    assert!(!env.dest.join("grande").exists(), "no se creó ni la carpeta del que no cabe");
    assert_eq!(status_of(&f, &chico), "done");
    assert_eq!(read(&env.dest.join("chico").join("b.txt")), b"hola");
}

#[test]
fn a_zip_that_fits_exactly_is_extracted() {
    let env = Env::new();
    let z = env.zip("justo.zip", &[("a.bin", &[1u8; 300])]);
    let f = run_with_free(&request(&[&z], env.cfg(), &[]), |_| Some(300));
    assert_eq!(status_of(&f, &z), "done");
}

#[test]
fn when_the_free_space_is_unknown_the_zip_is_extracted_anyway() {
    let env = Env::new();
    let z = env.zip("a.zip", &[("a.txt", b"x")]);
    let f = run_with_free(&request(&[&z], env.cfg(), &[]), |_| None);
    assert_eq!(status_of(&f, &z), "done");
}

#[test]
fn a_damaged_zip_reports_its_own_error_not_a_space_one() {
    let env = Env::new();
    let roto = env.src.join("roto.zip");
    fs::write(&roto, b"no soy un zip").expect("escribir");
    let f = run_with_free(&request(&[&roto], env.cfg(), &[]), |_| Some(0));
    let msg = f.results[0].message.clone().unwrap_or_default();
    assert_eq!(f.results[0].status, "error");
    assert!(!msg.contains("Espacio insuficiente"), "{msg}");
}

#[test]
fn the_real_measurement_lets_a_normal_batch_through() {
    let env = Env::new();
    let z = env.zip("a.zip", &[("a.txt", b"hola")]);
    let (f, _) = run(&request(&[&z], env.cfg(), &[]));
    assert_eq!(status_of(&f, &z), "done");
}
