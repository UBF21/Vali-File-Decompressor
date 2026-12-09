import NumberFlow from "@number-flow/react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { plural } from "./format";
import type { Finished, Progress } from "./types";
import { cn } from "@/lib/utils";

interface Props {
  finished: Finished;
  progress: Record<string, Progress>;
  pendingPasswords: number;
}

interface Summary {
  zips: number;
  files: number;
  failed: number;
  attention: boolean;
}

function summarize({ finished, progress, pendingPasswords }: Props): Summary {
  const all = Object.values(progress);
  const done = all.filter((p) => p.status === "done");
  const failed = all.filter((p) => p.status === "error").length;
  return {
    zips: done.length,
    files: done.reduce((sum, p) => sum + p.doneFiles, 0),
    failed,
    attention: failed + pendingPasswords > 0 || finished.cancelled,
  };
}

function headline(finished: Finished, attention: boolean): string {
  if (finished.cancelled) return "Extracción cancelada";
  return attention ? "Terminó, con pendientes" : "Todo extraído correctamente";
}

function Stat({ value, one, many }: { value: number; one: string; many: string }) {
  return (
    <div className="flex flex-col items-end">
      <strong className="text-lg leading-tight font-semibold tabular-nums">
        <NumberFlow value={value} locales="es" />
      </strong>
      <span className="text-xs text-muted-foreground">{value === 1 ? one : many}</span>
    </div>
  );
}

/** Resumen al terminar: celebra si todo salió bien y avisa claramente si algo quedó pendiente. */
export function ResultBanner(props: Props) {
  const s = summarize(props);
  const detail = [
    s.failed > 0 && plural(s.failed, "con error", "con errores"),
    props.pendingPasswords > 0 && plural(props.pendingPasswords, "pendiente de contraseña", "pendientes de contraseña"),
  ]
    .filter(Boolean)
    .join(" · ");
  const Icon = s.attention ? AlertTriangle : CheckCircle2;

  return (
    <div role="status" className={cn("flex animate-rise items-center gap-4 border-t px-8 py-4 max-[900px]:px-5", s.attention ? "bg-warning/10" : "bg-success/10")}>
      <span className={cn("grid size-10 shrink-0 animate-pop place-items-center rounded-full bg-card ring-1 ring-border", s.attention ? "text-warning" : "text-success")}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <h2 className="font-semibold">{headline(props.finished, s.attention)}</h2>
        <span className="text-xs text-muted-foreground">{detail || "Puedes abrir la carpeta o exportar el reporte."}</span>
      </div>
      <div className="ml-auto flex gap-6">
        <Stat value={s.zips} one="zip" many="zips" />
        <Stat value={s.files} one="archivo" many="archivos" />
      </div>
    </div>
  );
}
