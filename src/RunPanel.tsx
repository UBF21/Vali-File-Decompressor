import NumberFlow from "@number-flow/react";
import { FileArchive, Files, Hourglass, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { estimateRemaining, formatDuration } from "./format";
import type { Progress } from "./types";
import { Progress as Bar } from "@/components/ui/progress";

interface Props {
  overall: number;
  completed: number;
  total: number;
  progress: Record<string, Progress>;
}

/** Cronómetro que arranca al montarse el panel (la extracción empieza al mostrarlo). */
function useElapsed(): number {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  return now - start;
}

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

function Metric({ icon: Icon, label, children }: { icon: typeof Timer; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4" />
      </span>
      <div className="leading-tight">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="font-medium tabular-nums">{children}</div>
      </div>
    </div>
  );
}

/** Tarjeta de avance en vivo: porcentaje, archivo actual, tiempo transcurrido y estimado. */
export function RunPanel({ overall, completed, total, progress }: Props) {
  const elapsed = useElapsed();
  const remaining = estimateRemaining(elapsed, overall);
  const entries = Object.values(progress);
  const current = entries.find((p) => p.status === "running");
  const filesDone = entries.reduce((n, p) => n + p.doneFiles, 0);

  return (
    <section aria-live="polite" className="relative mx-8 mt-4 overflow-hidden rounded-2xl border bg-card p-5 shadow-xs animate-rise max-[900px]:mx-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span className="relative grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <span aria-hidden className="absolute inset-0 animate-live rounded-xl ring-2 ring-primary/30" />
            <FileArchive className="size-6 animate-float" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg leading-tight font-semibold">Descomprimiendo…</h2>
            <p className="truncate text-sm text-muted-foreground" title={current?.path}>
              {current ? baseName(current.path) : "Preparando archivos"}
            </p>
          </div>
        </div>
        <div className="text-4xl leading-none font-semibold tabular-nums">
          <NumberFlow value={Math.round(overall * 100)} suffix="%" locales="es" />
        </div>
      </div>

      <div className="relative mt-4">
        <Bar value={overall * 100} aria-label="Progreso total" className="h-2.5" />
        <span aria-hidden className="pointer-events-none absolute inset-0 animate-sheen rounded-full bg-[length:200%_100%] bg-gradient-to-r from-transparent via-white/30 to-transparent" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 min-[900px]:grid-cols-4">
        <Metric icon={Files} label="Zips">{Math.min(completed + 1, total)} de {total}</Metric>
        <Metric icon={FileArchive} label="Archivos extraídos">{filesDone.toLocaleString("es")}</Metric>
        <Metric icon={Timer} label="Transcurrido">{formatDuration(elapsed)}</Metric>
        <Metric icon={Hourglass} label="Tiempo estimado">{remaining === null ? "Calculando…" : `~${formatDuration(remaining)}`}</Metric>
      </div>
    </section>
  );
}
