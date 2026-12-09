import { CheckCircle2, CircleSlash, FileArchive, Lock, XCircle } from "lucide-react";
import { plural } from "./format";
import { STATUS_LABEL } from "./report";
import type { PreviewRow, Progress } from "./types";

export interface StatusView {
  tone: "ok" | "warn" | "bad" | "neutral";
  text: string;
  icon: React.ReactNode;
}

const stemOf = (fileName: string) => fileName.replace(/\.(zip|7z|rar)$/i, "");

/** Segmentos de la carpeta donde quedará un zip, de la etiqueta hacia dentro. */
export function destinationSegments(row: PreviewRow, perZip: boolean): string[] {
  const label = row.label.split(/[\\/]/).filter(Boolean);
  return perZip ? [...label, stemOf(row.fileName)] : label;
}

const FROM_PROGRESS: Record<string, (p: Progress) => StatusView> = {
  done: (p) => ({
    tone: "ok",
    text: p.message ?? `${plural(p.doneFiles, "archivo", "archivos")} extraídos`,
    icon: <CheckCircle2 size={16} />,
  }),
  error: (p) => ({ tone: "bad", text: p.message ?? STATUS_LABEL.error, icon: <XCircle size={16} /> }),
  "needs-password": () => ({ tone: "warn", text: STATUS_LABEL["needs-password"], icon: <Lock size={16} /> }),
  "wrong-password": () => ({ tone: "bad", text: STATUS_LABEL["wrong-password"], icon: <Lock size={16} /> }),
  cancelled: () => ({ tone: "neutral", text: STATUS_LABEL.cancelled, icon: <CircleSlash size={16} /> }),
};

export function statusOf(row: PreviewRow, progress: Progress | undefined): StatusView {
  if (row.error) return { tone: "bad", text: row.error, icon: <XCircle size={16} /> };
  const fromProgress = progress && FROM_PROGRESS[progress.status];
  if (fromProgress) return fromProgress(progress);
  if (row.encrypted) {
    return { tone: "warn", text: "Cifrado: requiere contraseña", icon: <Lock size={16} /> };
  }
  return { tone: "neutral", text: "Listo para extraer", icon: <FileArchive size={16} /> };
}
