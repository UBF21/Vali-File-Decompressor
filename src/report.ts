import { api, pickSavePath } from "./api";
import { toCsv } from "./format";
import type { HistoryEntry, RunStatus } from "./types";

export const STATUS_LABEL: Record<RunStatus, string> = {
  running: "Extrayendo",
  done: "Extraído",
  error: "Error",
  "needs-password": "Requiere contraseña",
  "wrong-password": "Contraseña incorrecta",
  cancelled: "Cancelado",
};

/** Pide dónde guardar y escribe el reporte del lote como CSV. Devuelve false si se canceló. */
export async function exportReport(entry: HistoryEntry): Promise<boolean> {
  const stamp = entry.date.slice(0, 10);
  const path = await pickSavePath(`reporte-${stamp}.csv`);
  if (!path) return false;
  const header = ["Archivo", "Estado", "Archivos extraídos", "Omitidos", "Etiqueta", "Carpeta destino", "Detalle"];
  const body = entry.results.map((r) => [
    r.fileName,
    STATUS_LABEL[r.status],
    String(r.files),
    String(r.skipped),
    r.label,
    r.outDir ?? "",
    r.message ?? "",
  ]);
  await api.exportText(path, toCsv([header, ...body]));
  return true;
}
