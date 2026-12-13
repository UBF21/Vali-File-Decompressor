import { CheckCircle2, ChevronRight, CircleSlash, FileArchive, FolderOpen, History, Lock, Sheet, TriangleAlert, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "./api";
import { formatDate, plural } from "./format";
import { pathParts, relativeDay, summarizeEntry, type EntrySummary } from "./historySummary";
import { EntryStats, HistoryTotals, OkBar, stagger } from "./HistoryStats";
import { PageHeader } from "./PageHeader";
import { exportReport, STATUS_LABEL } from "./report";
import type { HistoryEntry, RunStatus } from "./types";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

interface Props {
  entries: HistoryEntry[];
  clear: () => void;
}

const ICON: Record<RunStatus, React.ReactNode> = {
  running: null,
  done: <CheckCircle2 className="size-4" />,
  error: <XCircle className="size-4" />,
  "needs-password": <Lock className="size-4" />,
  "wrong-password": <Lock className="size-4" />,
  cancelled: <CircleSlash className="size-4" />,
};

const TONE: Record<RunStatus, string> = {
  running: "text-muted-foreground bg-muted",
  done: "text-success bg-success/10",
  error: "text-destructive bg-destructive/10",
  "needs-password": "text-warning bg-warning/10",
  "wrong-password": "text-destructive bg-destructive/10",
  cancelled: "text-muted-foreground bg-muted",
};

const SUMMARY_TONE: Record<EntrySummary["tone"], { chip: string; icon: React.ReactNode }> = {
  ok: { chip: "bg-success/10 text-success", icon: <CheckCircle2 className="size-4" /> },
  warn: { chip: "bg-warning/10 text-warning", icon: <TriangleAlert className="size-4" /> },
  bad: { chip: "bg-destructive/10 text-destructive", icon: <XCircle className="size-4" /> },
  neutral: { chip: "bg-muted text-muted-foreground", icon: <CircleSlash className="size-4" /> },
};

function EntryCard({ entry, active, onSelect, index }: { entry: HistoryEntry; active: boolean; onSelect: () => void; index: number }) {
  const s = summarizeEntry(entry);
  const tone = SUMMARY_TONE[s.tone];
  return (
    <button
      aria-current={active}
      onClick={onSelect}
      style={stagger(index)}
      className={cn(
        "group flex w-full animate-rise items-center gap-3 rounded-xl border border-transparent p-3 text-left transition-all hover:-translate-y-px hover:bg-card hover:shadow-xs active:translate-y-0",
        active && "border-border bg-card shadow-xs",
      )}
    >
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", tone.chip)}>{tone.icon}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-medium">{relativeDay(entry.date)}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{new Date(entry.date).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}</span>
        </span>
        <span className="truncate text-xs text-muted-foreground tabular-nums">
          {s.ok} de {plural(s.total, "zip", "zips")} · {plural(s.files, "archivo", "archivos")}
          {entry.cancelled ? " · cancelado" : ""}
        </span>
        <OkBar ok={s.ok} total={s.total} className="mt-1.5" />
      </span>
      <ChevronRight className={cn("size-4 shrink-0 text-faint transition-transform", active && "translate-x-0.5 text-primary")} />
    </button>
  );
}

function EntryList({ entries, selectedId, onSelect }: { entries: HistoryEntry[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <>
      <HistoryTotals entries={entries} />
      <ul className="flex flex-col gap-1 p-3">
        <li className="px-2 pt-1 pb-2 text-xs font-medium text-muted-foreground">{plural(entries.length, "lote", "lotes")}</li>
        {entries.map((e, i) => (
          <li key={e.id}>
            <EntryCard entry={e} active={e.id === selectedId} onSelect={() => onSelect(e.id)} index={i} />
          </li>
        ))}
      </ul>
    </>
  );
}

function PathCrumbs({ path }: { path: string }) {
  const parts = pathParts(path);
  return (
    <nav aria-label="Carpeta del lote" title={path} className="flex min-w-0 flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
      {parts.map((p, i) => (
        <span key={`${p}-${i}`} className="flex items-center gap-1">
          {i > 0 && <ChevronRight className="size-3 text-faint" aria-hidden />}
          <span className={cn(i === parts.length - 1 && "font-medium text-foreground")}>{p}</span>
        </span>
      ))}
    </nav>
  );
}

function ResultRow({ r, index }: { r: HistoryEntry["results"][number]; index: number }) {
  const detail = r.status === "done" ? plural(r.files, "archivo extraído", "archivos extraídos") : r.message && r.message !== STATUS_LABEL[r.status] ? r.message : null;
  return (
    <li style={stagger(index)} className="flex animate-rise items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/40 max-[700px]:flex-wrap">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg border bg-muted/50 text-muted-foreground">
        <FileArchive className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium" title={r.path}>
          {r.fileName}
        </div>
        <div className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          {r.label ? pathParts(r.label).map((p, i) => (
            <span key={`${p}-${i}`} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-3 text-faint" aria-hidden />}
              {p}
            </span>
          )) : "Sin etiqueta"}
        </div>
      </div>
      <div className="flex flex-col items-end gap-0.5 text-right max-[700px]:items-start">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", TONE[r.status])}>
          {ICON[r.status]}
          {STATUS_LABEL[r.status]}
        </span>
        {detail && <span className="text-xs text-muted-foreground tabular-nums">{detail}</span>}
      </div>
    </li>
  );
}

function ClearHistory({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Borrar historial
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar todo el historial?</AlertDialogTitle>
            <AlertDialogDescription>Solo se elimina el registro de lotes. Los archivos ya extraídos no se tocan.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Conservar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onConfirm}>
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Detail({ entry }: { entry: HistoryEntry }) {
  const open = () => api.openFolder(entry.batchRoot).catch((e) => toast.error(String(e)));
  const save = () =>
    exportReport(entry)
      .then((saved) => saved && toast.success("Reporte guardado"))
      .catch((e) => toast.error(`No se pudo guardar el reporte: ${e}`));
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="flex flex-col gap-5 p-6 max-[900px]:p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h2 className="text-lg font-semibold tabular-nums">{formatDate(entry.date)}</h2>
            <PathCrumbs path={entry.batchRoot} />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={open}>
              <FolderOpen /> Abrir carpeta
            </Button>
            <Button variant="outline" onClick={save}>
              <Sheet /> Exportar CSV
            </Button>
          </div>
        </div>

        <EntryStats entry={entry} />

        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {entry.results.map((r, i) => (
            <ResultRow key={r.path} r={r} index={i + 3} />
          ))}
        </ul>
      </div>
    </ScrollArea>
  );
}

function EmptyHistory() {
  return (
    <Empty className="flex-1 border-t">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-14 rounded-2xl bg-primary/10 text-primary">
          <History className="size-7" />
        </EmptyMedia>
        <EmptyTitle>Todavía no hay lotes</EmptyTitle>
        <EmptyDescription>Cuando extraigas tu primer lote aparecerá aquí, con su reporte y acceso directo a la carpeta.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent />
    </Empty>
  );
}

export function HistoryView({ entries, clear }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = entries.find((e) => e.id === selectedId) ?? entries[0] ?? null;

  return (
    <>
      <PageHeader title="Historial" description="Cada lote queda registrado para saber dónde está cada cosa.">
        {entries.length > 0 && <ClearHistory onConfirm={clear} />}
      </PageHeader>
      {!selected ? (
        <EmptyHistory />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1fr)] border-t max-[900px]:grid-cols-1 max-[900px]:grid-rows-[auto_1fr]">
          <ScrollArea className="max-h-full border-r bg-surface-2 max-[900px]:max-h-44 max-[900px]:border-r-0 max-[900px]:border-b">
            <EntryList entries={entries} selectedId={selected.id} onSelect={setSelectedId} />
          </ScrollArea>
          <Detail key={selected.id} entry={selected} />
        </div>
      )}
    </>
  );
}
