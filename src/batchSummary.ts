import type { PreviewRow, Progress } from "./types";

export interface BatchSummary {
  valid: PreviewRow[];
  encrypted: PreviewRow[];
  /** Cifrados a los que todavía no se les escribió contraseña. */
  missingPassword: PreviewRow[];
  /** Zips que el backend pidió reintentar con contraseña. */
  pending: PreviewRow[];
  completed: number;
  /** Avance total del lote entre 0 y 1. */
  overall: number;
}

const isTerminal = (p: Progress | undefined) => p !== undefined && p.status !== "running";

/** Avance de un archivo: fracción de archivos hechos si está en curso, 1 si ya terminó. */
function fractionOf(p: Progress | undefined): number {
  if (!p) return 0;
  if (p.status !== "running") return 1;
  return p.totalFiles ? p.doneFiles / p.totalFiles : 0;
}

export function summarizeBatch(
  rows: PreviewRow[],
  progress: Record<string, Progress>,
  targets: string[],
  passwords: Record<string, string>,
): BatchSummary {
  const valid = rows.filter((r) => !r.error);
  const encrypted = valid.filter((r) => r.encrypted);
  const pending = rows.filter((r) => {
    const status = progress[r.path]?.status;
    return status === "needs-password" || status === "wrong-password";
  });
  const sum = targets.reduce((acc, path) => acc + fractionOf(progress[path]), 0);
  return {
    valid,
    encrypted,
    missingPassword: encrypted.filter((r) => !passwords[r.path]),
    pending,
    completed: targets.filter((p) => isTerminal(progress[p])).length,
    overall: targets.length === 0 ? 0 : sum / targets.length,
  };
}
