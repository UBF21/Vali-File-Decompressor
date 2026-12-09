import { Braces, FolderTree, Regex, Tags } from "lucide-react";
import { CountUp, stagger } from "./HistoryStats";
import { profileInsights, totalRules } from "./profileSummary";
import type { Profile } from "./types";
import { cn } from "@/lib/utils";

interface StatProps {
  label: string;
  hint: string;
  value: number;
  icon: React.ReactNode;
  chip: string;
  index: number;
}

function Stat({ label, hint, value, icon, chip, index }: StatProps) {
  return (
    <div style={stagger(index)} className="flex animate-rise items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-shadow hover:shadow-sm">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", chip)}>{icon}</span>
      <div className="min-w-0">
        <div className="text-xs leading-tight text-muted-foreground">{label}</div>
        <div className="text-2xl font-semibold tabular-nums">
          <CountUp value={value} />
        </div>
        <div className="truncate text-xs text-muted-foreground">{hint}</div>
      </div>
    </div>
  );
}

/** Tres cifras del perfil seleccionado, derivadas de sus reglas. */
export function ProfileStats({ profile }: { profile: Profile }) {
  const s = profileInsights(profile);
  return (
    <div className="grid grid-cols-3 gap-3 max-[700px]:grid-cols-1">
      <Stat index={0} label="Reglas" hint="se aplica la primera que coincida" value={s.rules} icon={<Regex className="size-5" />} chip="bg-primary/10 text-primary" />
      <Stat index={1} label="Con subcarpetas" hint="carpeta armada con el nombre" value={s.dynamic} icon={<FolderTree className="size-5" />} chip="bg-success/10 text-success" />
      <Stat index={2} label="Datos capturados" hint="partes del nombre que se reutilizan" value={s.captures} icon={<Braces className="size-5" />} chip="bg-warning/10 text-warning" />
    </div>
  );
}

/** Resumen de todos los perfiles, arriba de la lista. */
export function ProfileTotals({ profiles }: { profiles: Profile[] }) {
  return (
    <div className="mx-3 mt-3 animate-rise rounded-xl border bg-card p-3 max-[900px]:hidden">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Tags className="size-3.5" /> En total
      </div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div>
          <div className="text-xl font-semibold tabular-nums">
            <CountUp value={profiles.length} />
          </div>
          <div className="text-xs text-muted-foreground">{profiles.length === 1 ? "perfil" : "perfiles"}</div>
        </div>
        <div className="text-right">
          <div className="text-xl font-semibold tabular-nums">
            <CountUp value={totalRules(profiles)} />
          </div>
          <div className="text-xs text-muted-foreground">{totalRules(profiles) === 1 ? "regla" : "reglas"}</div>
        </div>
      </div>
    </div>
  );
}
