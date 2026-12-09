use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Regla de etiquetado: si el nombre del zip (sin extensión) coincide con `pattern`,
/// el contenido se guarda en la carpeta resultante de renderizar `folder`.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Rule {
    pub id: String,
    pub name: String,
    pub pattern: String,
    pub folder: String,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Layout {
    /// Una subcarpeta por cada zip, con el nombre del zip.
    PerZip,
    /// Todo el contenido junto en la carpeta destino (o en la de la etiqueta).
    Merged,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Conflict {
    Rename,
    Skip,
    Overwrite,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct JobConfig {
    pub destination: String,
    pub batch_folder: bool,
    pub batch_name: Option<String>,
    pub layout: Layout,
    pub conflict: Conflict,
    pub rules: Vec<Rule>,
    pub fallback_folder: String,
    pub move_originals: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PreviewRow {
    pub path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub entries: u64,
    pub uncompressed_bytes: u64,
    pub encrypted: bool,
    /// «ZIP», «7z» o «RAR».
    pub format: &'static str,
    pub label: String,
    pub rule: Option<String>,
    pub out_dir: String,
    pub error: Option<String>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExtractRequest {
    pub items: Vec<String>,
    pub config: JobConfig,
    /// Contraseña por ruta de zip.
    pub passwords: HashMap<String, String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub index: usize,
    pub path: String,
    /// running | done | error | needs-password | wrong-password | cancelled
    pub status: &'static str,
    pub done_files: u64,
    pub total_files: u64,
    pub message: Option<String>,
    pub out_dir: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ItemResult {
    pub path: String,
    pub status: &'static str,
    pub files: u64,
    pub skipped: u64,
    pub message: Option<String>,
    pub out_dir: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Finished {
    pub batch_root: String,
    pub cancelled: bool,
    pub results: Vec<ItemResult>,
}
