import NumberFlow from "@number-flow/react";
import { Archive, FileCheck2, FileStack, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { summarizeEntry } from "./historySummary";
import type { HistoryEntry } from "./types";
import { cn } from "@/lib/utils";

/** Cuenta desde cero al aparecer, para que las cifras «lleguen» en vez de estar puestas. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setShown(value), 60);
    return () => clearTimeout(t);
  }, [value]);
  return <NumberFlow value={shown} locales="es" />;
}

/** Retraso escalonado: cada elemento entra un poco después que el anterior. */
export const stagger = (i: number): React.CSSProperties => ({ animationDelay: `${Math.min(i, 8) * 45}ms` });

interface StatProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  /** Colores del chip del ícono y de la cifra. */
  tone: { chip: string; text?: string };
  index: number;
}

function Stat({ label, value, icon, tone, index }: StatProps) {
  return (
    <div style={stagger(index)} className="flex animate-rise items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-shadow hover:shadow-sm">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", tone.chip)}>{icon}</span>
      <div className="min-w-0">
        <div className="text-xs leading-tight text-muted-foreground">{label}</div>
        <div className={cn("text-2xl font-semibold tabular-nums", tone.text)}>
          <CountUp value={value} />
        </div>
      </div>
    </div>
  );
}

const NEUTRAL = { chip: "bg-primary/10 text-primary" };
const GOOD = { chip: "bg-success/10 text-success" };

/** Tres cifras del lote seleccionado. */
export function EntryStats({ entry }: { entry: HistoryEntry }) {
  const s = summarizeEntry(entry);
  const pending = s.issues > 0 ? { chip: "bg-warning/10 text-warning", text: "text-warning" } : { chip: "bg-muted text-muted-foreground" };
  return (
    <div className="grid grid-cols-3 gap-3 max-[700px]:grid-cols-1">
      <Stat index={0} label="Zips extraídos" value={s.ok} icon={<FileCheck2 className="size-5" />} tone={GOOD} />
      <Stat index={1} label="Archivos creados" value={s.files} icon={<FileStack className="size-5" />} tone={NEUTRAL} />
      <Stat index={2} label="Con pendientes" value={s.issues} icon={<TriangleAlert className="size-5" />} tone={pending} />
    </div>
  );
}

/** Barra fina que muestra qué parte del lote se extrajo bien. */
export function OkBar({ ok, total, className }: { ok: number; total: number; className?: string }) {
  const pct = total === 0 ? 0 : Math.round((ok / total) * 100);
  return (
    <span aria-hidden className={cn("block h-1 overflow-hidden rounded-full bg-muted", className)}>
      <span className={cn("block h-full rounded-full transition-[width] duration-700 ease-out", pct === 100 ? "bg-success" : "bg-warning")} style={{ width: `${pct}%` }} />
    </span>
  );
}

/** Resumen de todos los lotes, arriba de la lista. */
export function HistoryTotals({ entries }: { entries: HistoryEntry[] }) {
  const all = entries.map(summarizeEntry);
  const zips = all.reduce((n, s) => n + s.ok, 0);
  const files = all.reduce((n, s) => n + s.files, 0);
  const total = all.reduce((n, s) => n + s.total, 0);
  const rate = total === 0 ? 0 : Math.round((zips / total) * 100);
  return (
    <div className="mx-3 mt-3 animate-rise rounded-xl border bg-card p-3 max-[900px]:hidden">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Archive className="size-3.5" /> En total
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div>
          <div className="text-xl font-semibold tabular-nums">
            <CountUp value={zips} />
          </div>
          <div className="text-xs text-muted-foreground">zips extraídos</div>
        </div>
        <div className="text-right">
          <div className="text-xl font-semibold tabular-nums">
            <CountUp value={files} />
          </div>
          <div className="text-xs text-muted-foreground">archivos</div>
        </div>
      </div>
      <OkBar ok={zips} total={total} className="mt-3" />
      <div className="mt-1.5 text-xs text-muted-foreground tabular-nums">{rate}% sin incidencias</div>
    </div>
  );
}
