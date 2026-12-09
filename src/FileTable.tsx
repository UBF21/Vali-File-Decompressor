import { ChevronRight, FileArchive, Lock, X } from "lucide-react";
import { formatBytes, plural } from "./format";
import { destinationSegments, statusOf, type StatusView } from "./rowStatus";
import type { Layout, PreviewRow, Profile, Progress as RunProgress } from "./types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface Props {
  rows: PreviewRow[];
  progress: Record<string, RunProgress>;
  passwords: Record<string, string>;
  layout: Layout;
  profile: Profile | null;
  running: boolean;
  onPassword: (path: string, value: string) => void;
  onRemove: (path: string) => void;
}

const TONE: Record<StatusView["tone"], string> = {
  ok: "text-success",
  warn: "text-warning",
  bad: "text-destructive",
  neutral: "text-muted-foreground",
};

function ruleNote(row: PreviewRow, profile: Profile | null): string {
  if (row.rule) return `Regla: ${row.rule}`;
  return profile && profile.rules.length > 0 ? "Sin regla coincidente" : "Sin etiqueta";
}

function Crumbs({ segments, title }: { segments: string[]; title: string }) {
  if (segments.length === 0) return <span className="text-muted-foreground">Carpeta del lote</span>;
  return (
    <div className="flex min-w-0 items-center gap-0.5 overflow-hidden whitespace-nowrap" title={title}>
      {segments.map((seg, i) => (
        <span key={`${seg}-${i}`} className="contents">
          {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-faint" aria-hidden />}
          <span className={cn("truncate", i === segments.length - 1 ? "font-medium" : "text-muted-foreground")}>{seg}</span>
        </span>
      ))}
    </div>
  );
}

function Running({ progress }: { progress: RunProgress }) {
  const pct = progress.totalFiles ? (progress.doneFiles / progress.totalFiles) * 100 : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-muted-foreground tabular-nums">
        {progress.doneFiles} de {progress.totalFiles} archivos
      </span>
      <Progress value={pct} aria-label="Progreso del archivo" />
    </div>
  );
}

function PasswordField({ row, progress, value, onChange }: { row: PreviewRow; progress?: RunProgress; value: string; onChange: (v: string) => void }) {
  const wrong = progress?.status === "wrong-password";
  return (
    <div className="flex items-center gap-2">
      <Input
        type="password"
        autoComplete="off"
        placeholder="Contraseña"
        className="h-8"
        aria-label={`Contraseña de ${row.fileName}`}
        aria-invalid={wrong}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {wrong && <span className="text-xs text-destructive">Incorrecta</span>}
    </div>
  );
}

function StatusCell({ row, progress, password, running, onPassword }: { row: PreviewRow; progress?: RunProgress; password: string; running: boolean; onPassword: (v: string) => void }) {
  if (progress?.status === "running") return <Running progress={progress} />;
  if (row.encrypted && !row.error && !running && progress?.status !== "done") {
    return <PasswordField row={row} progress={progress} value={password} onChange={onPassword} />;
  }
  const st = statusOf(row, progress);
  return (
    <div className={cn("flex items-center gap-2", TONE[st.tone])} title={st.text}>
      {st.icon}
      <span className="truncate">{st.text}</span>
    </div>
  );
}

function FileCell({ row }: { row: PreviewRow }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-[10px] border", row.encrypted ? "border-transparent bg-warning/10 text-warning" : "bg-surface-2 text-muted-foreground")}>
        {row.encrypted ? <Lock className="size-[18px]" /> : <FileArchive className="size-[18px]" />}
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-medium" title={row.path}>{row.fileName}</span>
        <span className="truncate text-xs text-muted-foreground tabular-nums">
          {formatBytes(row.sizeBytes)}
          {row.format !== "ZIP" && ` · ${row.format}`}
          {!row.error && (row.encrypted && row.entries === 0 ? " · contenido oculto hasta tener la clave" : ` · ${plural(row.entries, "archivo", "archivos")}`)}
        </span>
      </div>
    </div>
  );
}

function RowView({ row, index, props }: { row: PreviewRow; index: number; props: Props }) {
  const progress = props.progress[row.path];
  return (
    <TableRow className="h-16 animate-rise" style={{ animationDelay: `${Math.min(index, 10) * 28}ms` }}>
      <TableCell className="w-[30%] min-w-40 max-w-0 pl-6 @max-[720px]:w-[50%]">
        <FileCell row={row} />
      </TableCell>
      <TableCell className="max-w-0 @max-[720px]:hidden">
        <div className="flex min-w-0 flex-col">
          <Crumbs segments={destinationSegments(row, props.layout === "perZip")} title={row.outDir} />
          <span className="truncate text-xs text-muted-foreground">{ruleNote(row, props.profile)}</span>
        </div>
      </TableCell>
      <TableCell className="w-[26%] min-w-44 max-w-0 @max-[720px]:w-[40%]">
        <StatusCell row={row} progress={progress} password={props.passwords[row.path] ?? ""} running={props.running} onPassword={(v) => props.onPassword(row.path, v)} />
      </TableCell>
      <TableCell className="w-14 pr-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Quitar ${row.fileName} del lote`} disabled={props.running} onClick={() => props.onRemove(row.path)}>
              <X />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Quitar del lote</TooltipContent>
        </Tooltip>
      </TableCell>
    </TableRow>
  );
}

export function FileTable(props: Props) {
  return (
    <Table>
      <TableHeader className="sticky top-0 z-10 bg-card">
        <TableRow>
          <TableHead className="w-[30%] pl-6 @max-[720px]:w-[50%]">Archivo</TableHead>
          <TableHead className="@max-[720px]:hidden">Se guardará en</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead className="w-14">
            <span className="sr-only">Acciones</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {props.rows.map((row, i) => (
          <RowView key={row.path} row={row} index={i} props={props} />
        ))}
      </TableBody>
    </Table>
  );
}
