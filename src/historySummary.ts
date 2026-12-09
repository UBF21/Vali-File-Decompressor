import type { HistoryEntry } from "./types";

export interface EntrySummary {
  total: number;
  ok: number;
  files: number;
  /** Zips que no se extrajeron por error, contraseña o cancelación. */
  issues: number;
  tone: "ok" | "warn" | "bad" | "neutral";
}

export function summarizeEntry(entry: HistoryEntry): EntrySummary {
  const total = entry.results.length;
  const done = entry.results.filter((r) => r.status === "done");
  const issues = total - done.length;
  const hasError = entry.results.some((r) => r.status === "error" || r.status === "wrong-password");
  const tone = entry.cancelled ? "neutral" : hasError ? "bad" : issues > 0 ? "warn" : "ok";
  return { total, ok: done.length, files: done.reduce((n, r) => n + r.files, 0), issues, tone };
}

/** «Hoy», «Ayer» o la fecha corta, para identificar de un vistazo cuándo fue el lote. */
export function relativeDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days === 0) return "Hoy";
  if (days === 1) return "Ayer";
  if (days > 1 && days < 7) return `Hace ${days} días`;
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(d);
}

/** Separa «C:\a\b» o «/a/b» en partes para mostrarlas como ruta navegable. */
export const pathParts = (path: string): string[] => path.split(/[\\/]/).filter(Boolean);
