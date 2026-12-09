import { Check, FileArchive, ListChecks, LoaderCircle, PackageOpen, type LucideIcon } from "lucide-react";
import type { Phase } from "./hooks";
import { cn } from "@/lib/utils";

type StepState = "done" | "current" | "todo";

const STEPS: { label: string; icon: LucideIcon }[] = [
  { label: "Archivos", icon: FileArchive },
  { label: "Revisión", icon: ListChecks },
  { label: "Extracción", icon: PackageOpen },
];

function currentIndex(phase: Phase, hasRows: boolean): number {
  if (phase === "finished") return 3;
  if (phase === "running") return 2;
  return hasRows ? 1 : 0;
}

function stateOf(index: number, current: number): StepState {
  if (index < current) return "done";
  return index === current ? "current" : "todo";
}

const BADGE: Record<StepState, string> = {
  done: "bg-primary text-primary-foreground",
  current: "bg-primary text-primary-foreground shadow-[0_0_0_4px_color-mix(in_oklab,var(--primary)_18%,transparent)]",
  todo: "bg-muted text-faint",
};

function Badge({ state, icon: Icon, running }: { state: StepState; icon: LucideIcon; running: boolean }) {
  return (
    <span className={cn("relative grid size-8 shrink-0 place-items-center rounded-full transition-all duration-300", BADGE[state])}>
      {state === "current" && <span aria-hidden className="absolute inset-0 animate-live rounded-full ring-2 ring-primary/40" />}
      {state === "done" ? (
        <Check key="done" className="size-4 animate-pop" strokeWidth={2.5} />
      ) : running && state === "current" ? (
        <LoaderCircle className="size-4 animate-spin" />
      ) : (
        <Icon className="size-4" />
      )}
    </span>
  );
}

/** Conector entre pasos: se llena cuando el paso anterior queda completo. */
function Connector({ filled }: { filled: boolean }) {
  return (
    <span aria-hidden className="relative h-0.5 w-10 overflow-hidden rounded-full bg-border max-[1100px]:w-5">
      <span className={cn("absolute inset-y-0 left-0 bg-primary transition-[width] duration-500 ease-out", filled ? "w-full" : "w-0")} />
    </span>
  );
}

/** Indica en qué punto del flujo está la persona: elegir, revisar o extraer. */
export function Steps({ phase, hasRows }: { phase: Phase; hasRows: boolean }) {
  const current = currentIndex(phase, hasRows);
  return (
    <ol className="flex items-center gap-2 rounded-full border bg-card p-1.5 pr-4 shadow-xs" aria-label="Progreso del lote">
      {STEPS.map(({ label, icon }, i) => {
        const state = stateOf(i, current);
        return (
          <li key={label} aria-current={state === "current" ? "step" : undefined} className="flex items-center gap-2">
            {i > 0 && <Connector filled={i <= current} />}
            <Badge state={state} icon={icon} running={phase === "running"} />
            <span
              className={cn(
                "text-sm font-medium transition-colors",
                state === "current" ? "text-foreground" : state === "done" ? "text-muted-foreground" : "text-faint",
                state !== "current" && "max-[1100px]:hidden",
              )}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
