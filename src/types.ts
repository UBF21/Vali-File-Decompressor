export type Layout = "perZip" | "merged";
export type Conflict = "rename" | "skip" | "overwrite";

export interface Rule {
  id: string;
  name: string;
  pattern: string;
  folder: string;
}

export interface Profile {
  id: string;
  name: string;
  fallbackFolder: string;
  rules: Rule[];
}

export interface Settings {
  destination: string;
  batchFolder: boolean;
  batchName: string;
  layout: Layout;
  conflict: Conflict;
  moveOriginals: boolean;
  profileId: string | null;
  /** Ya vio la bienvenida; no se vuelve a mostrar sola. */
  onboarded: boolean;
}

export interface SampleSet {
  paths: string[];
  password: string;
  encrypted: string;
  destination: string;
}

export interface JobConfig {
  destination: string;
  batchFolder: boolean;
  batchName: string | null;
  layout: Layout;
  conflict: Conflict;
  rules: Rule[];
  fallbackFolder: string;
  moveOriginals: boolean;
}

export interface PreviewRow {
  path: string;
  fileName: string;
  sizeBytes: number;
  entries: number;
  uncompressedBytes: number;
  encrypted: boolean;
  format: string;
  label: string;
  rule: string | null;
  outDir: string;
  error: string | null;
}

export type RunStatus =
  | "running"
  | "done"
  | "error"
  | "needs-password"
  | "wrong-password"
  | "cancelled";

export interface Progress {
  index: number;
  path: string;
  status: RunStatus;
  doneFiles: number;
  totalFiles: number;
  message: string | null;
  outDir: string | null;
}

export interface ItemResult {
  path: string;
  status: RunStatus;
  files: number;
  skipped: number;
  message: string | null;
  outDir: string | null;
}

export interface Finished {
  batchRoot: string;
  cancelled: boolean;
  results: ItemResult[];
}

export interface HistoryEntry {
  id: string;
  date: string;
  batchRoot: string;
  cancelled: boolean;
  results: (ItemResult & { fileName: string; label: string })[];
}

export interface LabelTest {
  label: string;
  rule: string | null;
}
