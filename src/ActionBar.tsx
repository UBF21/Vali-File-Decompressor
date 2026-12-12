import { FolderOpen, Play, RotateCcw, Sheet, X } from "lucide-react";
import { formatBytes, plural } from "./format";
import type { Shortfall } from "./freeSpace";
import type { Phase } from "./hooks";
import type { PreviewRow } from "./types";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Kbd } from "@/components/ui/kbd";

interface Props {
  phase: Phase;
  rows: PreviewRow[];
  destinationMissing: boolean;
  shortfall: Shortfall | null;
  missingPassword: number;
  completed: number;
  total: number;
  overall: number;
  pending: number;
  canRetry: boolean;
  canExport: boolean;
  onStart: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onExport: () => void;
  onOpen: () => void;
  onReset: () => void;
}

function Running({ completed, total, overall }: Pick<Props, "completed" | "total" | "overall">) {
  return (
    <div className="flex max-w-80 flex-col gap-1.5">
      <span className="flex items-center gap-2 font-medium tabular-nums">
        <span className="size-2 animate-live rounded-full bg-primary" aria-hidden />
        Extrayendo {Math.min(completed + 1, total)} de {total}
      </span>
      <Progress value={overall * 100} aria-label="Progreso total" />
    </div>
  );
}

function Hint(p: Props) {
  const valid = p.rows.filter((r) => !r.error).length;
  if (p.phase === "finished") return <span className="text-muted-foreground">Revisa el resultado de cada archivo en la lista.</span>;
  if (p.rows.length === 0) return <span className="text-muted-foreground">Agrega archivos para empezar.</span>;
  if (p.destinationMissing) return <span className="font-medium">Elige una carpeta destino para continuar.</span>;
  if (p.shortfall) {
    return (
      <span role="status" className="font-medium text-warning">
        Puede faltar espacio en el destino: hacen falta {formatBytes(p.shortfall.needed)} y hay {formatBytes(p.shortfall.free)} libres.
      </span>
    );
  }
  if (p.missingPassword > 0) {
    return (
      <span className="font-medium text-warning">
        {plural(p.missingPassword, "zip cifrado sin contraseña", "zips cifrados sin contraseña")}: se omitirán.
      </span>
    );
  }
  return <span className="text-muted-foreground">{plural(valid, "zip listo", "zips listos")} para extraer.</span>;
}

function FinishedButtons(p: Props) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {p.pending > 0 && (
        <Button variant="outline" onClick={p.onRetry} disabled={!p.canRetry}>
          <RotateCcw /> Reintentar {p.pending}
        </Button>
      )}
      <Button variant="outline" disabled={!p.canExport} onClick={p.onExport}>
        <Sheet /> Reporte
      </Button>
      <Button variant="outline" onClick={p.onOpen}>
        <FolderOpen /> Abrir carpeta
      </Button>
      <Button size="lg" onClick={p.onReset}>
        Nuevo lote
      </Button>
    </div>
  );
}

function StartButton(p: Props) {
  const valid = p.rows.filter((r) => !r.error).length;
  return (
    <Button size="lg" className="px-6" disabled={valid === 0 || p.destinationMissing} onClick={p.onStart}>
      <Play className="fill-current" />
      Extraer {valid > 0 ? plural(valid, "zip", "zips") : ""}
      <Kbd className="ml-1 hidden bg-primary-foreground/15 text-primary-foreground min-[1100px]:inline-flex">Ctrl ↵</Kbd>
    </Button>
  );
}

export function ActionBar(props: Props) {
  const { phase } = props;
  return (
    <footer className="flex min-h-[72px] flex-wrap items-center gap-x-4 gap-y-2 border-t bg-card px-6 py-3 max-[900px]:px-4">
      <div className="min-w-0 flex-1">
        {phase === "running" ? <Running {...props} /> : <Hint {...props} />}
      </div>
      {phase === "running" && (
        <Button variant="outline" className="text-destructive" onClick={props.onCancel}>
          <X /> Cancelar
        </Button>
      )}
      {phase === "finished" && <FinishedButtons {...props} />}
      {phase === "idle" && <StartButton {...props} />}
    </footer>
  );
}
