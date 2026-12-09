use crate::models::{JobConfig, Layout, Rule};
use chrono::{Local, NaiveDate};
use regex::{Captures, Regex, RegexBuilder};
use std::path::{Path, PathBuf};

const RESERVED: [&str; 22] = [
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Deja un segmento de ruta válido en Windows, macOS y Linux.
pub fn sanitize_segment(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches(['.', ' ']).to_string();
    if trimmed.is_empty() || trimmed == ".." {
        return String::new();
    }
    let stem_upper = trimmed.split('.').next().unwrap_or("").to_uppercase();
    if RESERVED.contains(&stem_upper.as_str()) {
        return format!("_{trimmed}");
    }
    trimmed
}

fn sanitize_path(raw: &str) -> PathBuf {
    raw.split(['/', '\\'])
        .map(sanitize_segment)
        .filter(|s| !s.is_empty())
        .collect()
}

pub fn zip_stem(path: &Path) -> String {
    path.file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "zip".to_string())
}

pub fn compile(pattern: &str) -> Result<Regex, String> {
    RegexBuilder::new(pattern)
        .case_insensitive(true)
        .size_limit(1 << 20)
        .build()
        .map_err(|e| e.to_string())
}

fn placeholder_value(key: &str, caps: &Captures, stem: &str, today: NaiveDate) -> String {
    if let Ok(i) = key.parse::<usize>() {
        return caps.get(i).map(|c| c.as_str().to_string()).unwrap_or_default();
    }
    if let Some(c) = caps.name(key) {
        return c.as_str().to_string();
    }
    match key {
        "zip" => stem.to_string(),
        "hoy" => today.format("%Y-%m-%d").to_string(),
        "anio" => today.format("%Y").to_string(),
        "mes" => today.format("%m").to_string(),
        "dia" => today.format("%d").to_string(),
        _ => String::new(),
    }
}

/// Reemplaza cada `{marcador}` de la plantilla; un `{` sin cierre se deja tal cual.
fn render(template: &str, caps: &Captures, stem: &str, today: NaiveDate) -> String {
    let mut out = String::with_capacity(template.len());
    let mut rest = template;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let after = &rest[open + 1..];
        match after.find('}') {
            Some(close) if !after[..close].contains('{') => {
                out.push_str(&placeholder_value(after[..close].trim(), caps, stem, today));
                rest = &after[close + 1..];
            }
            _ => {
                out.push('{');
                rest = after;
            }
        }
    }
    out.push_str(rest);
    out
}

/// Devuelve la carpeta relativa (etiqueta) y el nombre de la regla que coincidió.
pub fn resolve_label(stem: &str, rules: &[Rule], fallback: &str) -> (PathBuf, Option<String>) {
    let today = Local::now().date_naive();
    for rule in rules {
        let Ok(re) = compile(&rule.pattern) else { continue };
        if let Some(caps) = re.captures(stem) {
            let folder = sanitize_path(&render(&rule.folder, &caps, stem, today));
            if !folder.as_os_str().is_empty() {
                return (folder, Some(rule.name.clone()));
            }
        }
    }
    if rules.is_empty() {
        (PathBuf::new(), None)
    } else {
        (sanitize_path(fallback), None)
    }
}

pub fn batch_root(cfg: &JobConfig) -> PathBuf {
    let mut root = PathBuf::from(&cfg.destination);
    if cfg.batch_folder {
        let default = format!("Lote_{}", Local::now().format("%Y-%m-%d"));
        let name = cfg
            .batch_name
            .as_deref()
            .map(sanitize_segment)
            .filter(|n| !n.is_empty())
            .unwrap_or(default);
        root.push(name);
    }
    root
}

pub struct Plan {
    pub label: PathBuf,
    pub rule: Option<String>,
    pub out_dir: PathBuf,
}

pub fn plan(zip: &Path, cfg: &JobConfig) -> Plan {
    let stem = zip_stem(zip);
    let (label, rule) = resolve_label(&stem, &cfg.rules, &cfg.fallback_folder);
    let mut out_dir = batch_root(cfg).join(&label);
    if cfg.layout == Layout::PerZip {
        let seg = sanitize_segment(&stem);
        out_dir.push(if seg.is_empty() { "zip".to_string() } else { seg });
    }
    Plan { label, rule, out_dir }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::Conflict;

    fn rule(pattern: &str, folder: &str) -> Rule {
        Rule {
            id: "r".into(),
            name: "regla".into(),
            pattern: pattern.into(),
            folder: folder.into(),
        }
    }

    fn config(layout: Layout, rules: Vec<Rule>) -> JobConfig {
        JobConfig {
            destination: "dest".into(),
            batch_folder: false,
            batch_name: None,
            layout,
            conflict: Conflict::Rename,
            rules,
            fallback_folder: "Sin clasificar".into(),
            move_originals: false,
        }
    }

    #[test]
    fn sanitize_replaces_invalid_characters() {
        assert_eq!(sanitize_segment("a<b>:c?"), "a_b__c_");
    }

    #[test]
    fn sanitize_rejects_traversal_and_blank() {
        assert_eq!(sanitize_segment(".."), "");
        assert_eq!(sanitize_segment("  . "), "");
    }

    #[test]
    fn sanitize_prefixes_reserved_windows_names() {
        assert_eq!(sanitize_segment("con"), "_con");
        assert_eq!(sanitize_segment("NUL.txt"), "_NUL.txt");
    }

    #[test]
    fn label_uses_named_captures() {
        let rules = vec![rule(
            r"^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})",
            "{cliente}/{anio}-{mes}",
        )];
        let (label, name) = resolve_label("ACME_20261207", &rules, "Otros");
        assert_eq!(label, PathBuf::from("ACME").join("2026-12"));
        assert_eq!(name.as_deref(), Some("regla"));
    }

    #[test]
    fn label_supports_numbered_groups_and_zip_name() {
        let rules = vec![rule(r"^(\d+)_", "Exp/{1}/{zip}")];
        let (label, _) = resolve_label("0042_contrato", &rules, "");
        assert_eq!(label, PathBuf::from("Exp").join("0042").join("0042_contrato"));
    }

    #[test]
    fn label_pattern_is_case_insensitive() {
        let rules = vec![rule("factura", "Facturas")];
        let (label, _) = resolve_label("FACTURA_enero", &rules, "");
        assert_eq!(label, PathBuf::from("Facturas"));
    }

    #[test]
    fn first_matching_rule_wins() {
        let rules = vec![rule("a", "Primera"), rule("a", "Segunda")];
        let (label, _) = resolve_label("a", &rules, "");
        assert_eq!(label, PathBuf::from("Primera"));
    }

    #[test]
    fn no_rules_means_no_label_and_unmatched_uses_fallback() {
        assert_eq!(resolve_label("x", &[], "Otros").0, PathBuf::new());
        let rules = vec![rule("^zzz", "Z")];
        assert_eq!(resolve_label("x", &rules, "Otros").0, PathBuf::from("Otros"));
    }

    #[test]
    fn invalid_regex_is_skipped_without_panicking() {
        let rules = vec![rule("(", "Roto"), rule("x", "Bueno")];
        assert_eq!(resolve_label("x", &rules, "").0, PathBuf::from("Bueno"));
    }

    #[test]
    fn captured_traversal_cannot_escape_the_label() {
        let rules = vec![rule(r"^(?P<dir>.+)$", "{dir}")];
        let (label, _) = resolve_label("../../etc", &rules, "");
        assert!(label.components().all(|c| matches!(c, std::path::Component::Normal(_))));
    }

    #[test]
    fn unclosed_brace_is_kept_literally() {
        let rules = vec![rule("x", "a{b")];
        assert_eq!(resolve_label("x", &rules, "").0, PathBuf::from("a{b"));
    }

    #[test]
    fn per_zip_layout_appends_zip_name() {
        let cfg = config(Layout::PerZip, vec![rule("^acme", "ACME")]);
        let p = plan(Path::new("acme_01.zip"), &cfg);
        assert_eq!(p.out_dir, PathBuf::from("dest").join("ACME").join("acme_01"));
    }

    #[test]
    fn merged_layout_uses_label_only() {
        let cfg = config(Layout::Merged, vec![rule("^acme", "ACME")]);
        let p = plan(Path::new("acme_01.zip"), &cfg);
        assert_eq!(p.out_dir, PathBuf::from("dest").join("ACME"));
    }

    #[test]
    fn batch_folder_wraps_destination() {
        let mut cfg = config(Layout::Merged, vec![]);
        cfg.batch_folder = true;
        cfg.batch_name = Some("Cierre: Dic".into());
        assert_eq!(batch_root(&cfg), PathBuf::from("dest").join("Cierre_ Dic"));
    }
}
