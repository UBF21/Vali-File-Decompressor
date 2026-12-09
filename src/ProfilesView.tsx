import { ChevronRight, FlaskConical, FolderTree, ListPlus, Plus, Regex, Tags, Trash2, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "./api";
import { uid } from "./format";
import { stagger } from "./HistoryStats";
import { PageHeader } from "./PageHeader";
import { ProfileStats, ProfileTotals } from "./ProfileStats";
import type { LabelTest, Profile, Rule } from "./types";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface Props {
  profiles: Profile[];
  setProfiles: (next: Profile[] | ((prev: Profile[]) => Profile[])) => void;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
}

interface Preset {
  label: string;
  rule: Omit<Rule, "id">;
  sample: string;
}

const PRESETS: Preset[] = [
  {
    label: "Cliente_AAAAMMDD → Cliente/AAAA-MM",
    rule: { name: "Por cliente y mes", pattern: String.raw`^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})`, folder: "{cliente}/{anio}-{mes}" },
    sample: "ACME_20261207",
  },
  { label: "Nombre con la palabra «factura»", rule: { name: "Facturas", pattern: "factura", folder: "Facturas" }, sample: "factura_diciembre" },
  {
    label: "Empieza con un código numérico",
    rule: { name: "Por código", pattern: String.raw`^(?P<codigo>\d{4,})`, folder: "Expedientes/{codigo}" },
    sample: "000482_contrato",
  },
];

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function usePatternError(pattern: string): string | null {
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebounced(pattern, 250);
  useEffect(() => {
    let alive = true;
    api
      .validatePattern(debounced)
      .then(() => alive && setError(null))
      .catch((e) => alive && setError(String(e).split("\n").pop() ?? "Patrón no válido"));
    return () => {
      alive = false;
    };
  }, [debounced]);
  return error;
}

function RuleCard({ rule, index, onChange, onRemove }: { rule: Rule; index: number; onChange: (patch: Partial<Rule>) => void; onRemove: () => void }) {
  const invalid = usePatternError(rule.pattern);
  return (
    <div style={stagger(index + 3)} className="animate-rise overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-sm">
      <div className="flex items-center gap-3 border-b bg-surface-2 px-4 py-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Regex className="size-4" />
        </span>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">Regla {index + 1}</span>
        <Input aria-label="Nombre de la regla" className="h-8 flex-1 border-transparent bg-transparent px-2 font-medium shadow-none hover:bg-muted/60 focus-visible:bg-background" value={rule.name} onChange={(e) => onChange({ name: e.target.value })} />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" aria-label={`Eliminar la regla ${rule.name}`} onClick={onRemove}>
              <Trash2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Eliminar regla</TooltipContent>
        </Tooltip>
      </div>
      <div className="grid grid-cols-2 gap-4 p-4 max-[1000px]:grid-cols-1">
        <Field
          id={`rp-${rule.id}`}
          label="Cuando el nombre coincide con"
          hint={invalid ? undefined : "Expresión regular; los grupos con nombre pasan a la carpeta."}
        >
          <Input id={`rp-${rule.id}`} className="font-mono text-sm" value={rule.pattern} placeholder="^(?P<cliente>[^_]+)_" aria-invalid={invalid !== null} onChange={(e) => onChange({ pattern: e.target.value })} />
          {invalid && (
            <p role="alert" className="text-xs text-destructive">
              {invalid}
            </p>
          )}
        </Field>
        <Field id={`rf-${rule.id}`} label="Guardar en la carpeta" hint="Usa «/» para crear subcarpetas.">
          <Input id={`rf-${rule.id}`} className="font-mono text-sm" value={rule.folder} placeholder="{cliente}/{anio}-{mes}" onChange={(e) => onChange({ folder: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

function LabelPath({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 font-mono text-sm">
      <FolderTree className="size-4 text-primary" aria-hidden />
      {label
        .split("/")
        .filter(Boolean)
        .map((part, i) => (
          <span key={`${part}-${i}`} className="inline-flex items-center gap-1.5">
            {i > 0 && <ChevronRight className="size-3 text-faint" aria-hidden />}
            {part}
          </span>
        ))}
    </span>
  );
}

function Tester({ profile }: { profile: Profile }) {
  const [sample, setSample] = useState(PRESETS[0].sample);
  const [result, setResult] = useState<LabelTest | null>(null);
  const debounced = useDebounced(sample, 200);

  useEffect(() => {
    let alive = true;
    api
      .testLabel(debounced, profile.rules, profile.fallbackFolder)
      .then((r) => alive && setResult(r))
      .catch(() => alive && setResult(null));
    return () => {
      alive = false;
    };
  }, [debounced, profile.rules, profile.fallbackFolder]);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed bg-surface-2 p-4">
      <div className="flex items-center gap-2 font-medium">
        <FlaskConical className="size-4 text-primary" /> Probar con un nombre de archivo
      </div>
      <Input aria-label="Nombre de archivo de prueba" value={sample} onChange={(e) => setSample(e.target.value)} placeholder="Escribe un nombre sin «.zip»" />
      <div aria-live="polite" className="min-h-9">
        {result &&
          (result.label ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <LabelPath label={result.label} />
              <span className="text-xs text-muted-foreground">{result.rule ? `por la regla «${result.rule}»` : "ninguna regla coincide: carpeta de respaldo"}</span>
            </div>
          ) : (
            <span className="text-muted-foreground">Sin etiqueta: se guardaría directamente en el lote.</span>
          ))}
      </div>
    </div>
  );
}

function ProfileList({ profiles, selectedId, onSelect }: { profiles: Profile[]; selectedId: string | null; onSelect: (id: string) => void }) {
  if (profiles.length === 0) {
    return (
      <Empty className="p-6">
        <EmptyHeader>
          <EmptyTitle>Aún no hay perfiles</EmptyTitle>
          <EmptyDescription>Crea uno para ordenar los zips por cliente, fecha o tipo de documento.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <>
    <ProfileTotals profiles={profiles} />
    <ul className="flex flex-col gap-1 p-3">
      {profiles.map((p, i) => (
        <li key={p.id}>
          <button
            aria-current={p.id === selectedId}
            onClick={() => onSelect(p.id)}
            style={stagger(i)}
            className={cn("flex w-full animate-rise items-center gap-3 rounded-xl border border-transparent p-3 text-left transition-all hover:-translate-y-px hover:bg-card hover:shadow-xs active:translate-y-0", p.id === selectedId && "border-border bg-card shadow-xs")}
          >
            <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground transition-colors", p.id === selectedId && "bg-primary/10 text-primary")}>
              <Tags className="size-5" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{p.name}</span>
              <span className="text-xs text-muted-foreground">
                {p.rules.length} {p.rules.length === 1 ? "regla" : "reglas"}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
    </>
  );
}

function RulesHelp() {
  const code = "rounded-md border bg-muted px-1.5 py-0.5 font-mono text-xs";
  return (
    <p className="text-sm text-pretty text-muted-foreground">
      Se aplica la primera que coincida. En la carpeta puedes usar <code className={code}>{"{nombre}"}</code> para un dato capturado, <code className={code}>{"{zip}"}</code>, <code className={code}>{"{hoy}"}</code>,{" "}
      <code className={code}>{"{anio}"}</code>, <code className={code}>{"{mes}"}</code> y <code className={code}>{"{dia}"}</code>.
    </p>
  );
}

function PresetButtons({ onPick, title }: { onPick: (p: Preset) => void; title: string }) {
  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Wand2 className="size-3.5" /> {title}
      </h3>
      <div className="grid grid-cols-3 gap-2 max-[1100px]:grid-cols-1">
        {PRESETS.map((p) => (
          <button
            key={p.rule.name}
            onClick={() => onPick(p)}
            className="group flex items-start gap-3 rounded-xl border bg-card p-3 text-left transition-all hover:border-primary/40 hover:bg-primary/[0.03] hover:shadow-xs focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary transition-transform group-hover:scale-105">
              <ListPlus className="size-4" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">{p.rule.name}</span>
              <span className="text-xs text-pretty text-muted-foreground">{p.label}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function DeleteProfile({ name, onConfirm }: { name: string; onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setOpen(true)}>
        <Trash2 /> Eliminar perfil
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar «{name}»?</AlertDialogTitle>
            <AlertDialogDescription>Se borrarán sus reglas. Los lotes ya extraídos no se modifican.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Conservar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onConfirm}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function RulesSection({ profile, update }: { profile: Profile; update: (patch: Partial<Profile>) => void }) {
  const updateRule = (id: string, patch: Partial<Rule>) => update({ rules: profile.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const addRule = (preset?: Preset) => {
    const rule: Rule = preset ? { id: uid(), ...preset.rule } : { id: uid(), name: "Nueva regla", pattern: "", folder: "" };
    update({ rules: [...profile.rules, rule] });
  };
  const empty = profile.rules.length === 0;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-prose space-y-1">
          <h2 className="font-semibold">Reglas</h2>
          <RulesHelp />
        </div>
        {!empty && (
          <Button variant="outline" onClick={() => addRule()}>
            <Plus /> Agregar regla
          </Button>
        )}
      </div>
      {profile.rules.map((rule, i) => (
        <RuleCard key={rule.id} rule={rule} index={i} onChange={(patch) => updateRule(rule.id, patch)} onRemove={() => update({ rules: profile.rules.filter((r) => r.id !== rule.id) })} />
      ))}
      <PresetButtons title={empty ? "Empieza con un ejemplo" : "O agrega otra desde un ejemplo"} onPick={addRule} />
      {empty && (
        <Button className="self-start" onClick={() => addRule()}>
          <Plus /> Crear regla desde cero
        </Button>
      )}
    </section>
  );
}

function Editor({ profile, update, onDelete }: { profile: Profile; update: (patch: Partial<Profile>) => void; onDelete: () => void }) {
  return (
    <ScrollArea className="h-full">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6 max-[900px]:p-4">
        <ProfileStats profile={profile} />
        <div className="grid grid-cols-2 gap-4 rounded-xl border bg-card p-4 max-[1000px]:grid-cols-1">
          <Field id="pname" label="Nombre del perfil">
            <Input id="pname" value={profile.name} onChange={(e) => update({ name: e.target.value })} />
          </Field>
          <Field id="pfallback" label="Si ninguna regla coincide" hint="Carpeta donde cae lo que no encaja con nada.">
            <Input id="pfallback" value={profile.fallbackFolder} placeholder="Sin clasificar" onChange={(e) => update({ fallbackFolder: e.target.value })} />
          </Field>
        </div>
        <RulesSection profile={profile} update={update} />
        <Tester profile={profile} />
        <div className="flex justify-end border-t pt-4">
          <DeleteProfile name={profile.name} onConfirm={onDelete} />
        </div>
      </div>
    </ScrollArea>
  );
}

export function ProfilesView({ profiles, setProfiles, selectedId, setSelectedId }: Props) {
  const selected = profiles.find((p) => p.id === selectedId) ?? null;
  const update = (patch: Partial<Profile>) => setProfiles((prev) => prev.map((p) => (p.id === selectedId ? { ...p, ...patch } : p)));
  const create = () => {
    const profile: Profile = { id: uid(), name: "Nuevo perfil", fallbackFolder: "Sin clasificar", rules: [] };
    setProfiles((prev) => [...prev, profile]);
    setSelectedId(profile.id);
  };
  const remove = () => {
    setProfiles((prev) => prev.filter((p) => p.id !== selectedId));
    setSelectedId(null);
  };

  return (
    <>
      <PageHeader title="Perfiles de etiquetado" description="Reglas que clasifican cada zip en una carpeta según su nombre.">
        <Button size="lg" onClick={create}>
          <Plus /> Nuevo perfil
        </Button>
      </PageHeader>
      <div className="grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1fr)] border-t max-[900px]:grid-cols-1 max-[900px]:grid-rows-[auto_1fr]">
        <ScrollArea className="max-h-full border-r bg-surface-2 max-[900px]:max-h-44 max-[900px]:border-r-0 max-[900px]:border-b">
          <ProfileList profiles={profiles} selectedId={selectedId} onSelect={setSelectedId} />
        </ScrollArea>
        <div className="min-h-0">
          {selected ? (
            <Editor key={selected.id} profile={selected} update={update} onDelete={remove} />
          ) : (
            <Empty className="h-full">
              <EmptyHeader>
                <EmptyMedia variant="icon" className="size-14 rounded-2xl bg-primary/10 text-primary">
                  <Tags className="size-7" />
                </EmptyMedia>
                <EmptyTitle>Selecciona o crea un perfil</EmptyTitle>
                <EmptyDescription>Con una regla como ACME_20261207.zip → <span className="whitespace-nowrap">ACME/2026-12</span> el orden se arma solo, sin mover archivos a mano.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </div>
    </>
  );
}
