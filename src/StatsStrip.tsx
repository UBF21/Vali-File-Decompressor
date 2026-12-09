import NumberFlow from "@number-flow/react";
import { formatBytes } from "./format";
import type { PreviewRow } from "./types";
import { Skeleton } from "@/components/ui/skeleton";

interface Tile {
  label: string;
  value: React.ReactNode;
}

function tilesFor(rows: PreviewRow[]): Tile[] {
  const valid = rows.filter((r) => !r.error);
  const broken = rows.length - valid.length;
  return [
    { label: "Zips", value: <NumberFlow value={rows.length} locales="es" /> },
    { label: "Tamaño", value: formatBytes(rows.reduce((sum, r) => sum + r.sizeBytes, 0)) },
    { label: "Archivos dentro", value: <NumberFlow value={valid.reduce((sum, r) => sum + r.entries, 0)} locales="es" /> },
    { label: "Cifrados", value: <NumberFlow value={valid.filter((r) => r.encrypted).length} locales="es" /> },
    ...(broken > 0 ? [{ label: "Dañados", value: <span className="text-destructive"><NumberFlow value={broken} locales="es" /></span> }] : []),
  ];
}

/** Métricas del lote de un vistazo. En ventanas estrechas se compacta en una fila, y se esconde en las bajas para dar espacio a la lista. */
export function StatsStrip({ rows, loading }: { rows: PreviewRow[]; loading: boolean }) {
  return (
    <div className="grid grid-flow-col auto-cols-fr gap-3 px-6 pt-4 max-[900px]:flex max-[900px]:flex-wrap max-[900px]:gap-2 max-[900px]:px-4 [@media(max-height:700px)]:hidden" aria-label="Resumen del lote">
      {tilesFor(rows).map((t) => (
        <div key={t.label} className="flex flex-col gap-1 rounded-xl border bg-card px-4 py-3 max-[900px]:flex-row max-[900px]:items-baseline max-[900px]:gap-2 max-[900px]:rounded-lg max-[900px]:px-3 max-[900px]:py-1.5">
          <span className="text-xs text-muted-foreground">{t.label}</span>
          {loading ? <Skeleton className="h-6 w-16" /> : <strong className="text-lg leading-tight font-semibold tabular-nums max-[900px]:text-sm">{t.value}</strong>}
        </div>
      ))}
    </div>
  );
}
