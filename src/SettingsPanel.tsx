import { CopyPlus, Replace, SkipForward, Tag, Tags } from "lucide-react";
import type { Conflict, Profile, Settings } from "./types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichSelect, type RichOption } from "@/components/rich-select";
import { Switch } from "@/components/ui/switch";

interface Props {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  profiles: Profile[];
  disabled: boolean;
  onEditProfiles: () => void;
}

const NO_PROFILE = "none";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="px-1 text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  return <div className="divide-y overflow-hidden rounded-xl border bg-card">{children}</div>;
}

function Row({ label, hint, htmlFor, children }: { label: string; hint?: React.ReactNode; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-13 items-center justify-between gap-3 px-3 py-2">
      <div className="min-w-0">
        <Label htmlFor={htmlFor} className="font-medium">
          {label}
        </Label>
        {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function BatchFolderSection({ settings, update, disabled }: Pick<Props, "settings" | "update" | "disabled">) {
  return (
    <Section title="Carpeta del lote">
      <Group>
        <Row label="Crear una carpeta nueva" hint="Agrupa todo el contenido junto.">
          <Switch aria-label="Crear carpeta para este lote" checked={settings.batchFolder} disabled={disabled} onCheckedChange={(batchFolder) => update({ batchFolder })} />
        </Row>
        {settings.batchFolder && (
          <div className="p-3">
            <Input value={settings.batchName} placeholder="Lote_AAAA-MM-DD (automático)" aria-label="Nombre de la carpeta del lote" disabled={disabled} onChange={(e) => update({ batchName: e.target.value })} />
          </div>
        )}
      </Group>
    </Section>
  );
}
function profileOptions(profiles: Profile[]): RichOption[] {
  const none: RichOption = { value: NO_PROFILE, label: "Sin etiquetas", description: "Todo va a la misma carpeta", icon: Tag };
  const rest = profiles.map((p) => ({
    value: p.id,
    label: p.name,
    description: `${p.rules.length} ${p.rules.length === 1 ? "regla" : "reglas"}`,
    icon: Tags,
  }));
  return [none, ...rest];
}

const CONFLICTS: RichOption[] = [
  { value: "rename", label: "Conservar ambos", description: "Agrega (1) al nombre del nuevo", icon: CopyPlus },
  { value: "skip", label: "Omitir el nuevo", description: "Deja intacto lo que ya existe", icon: SkipForward },
  { value: "overwrite", label: "Reemplazar", description: "Sobrescribe el archivo existente", icon: Replace },
];

function TaggingSection({ settings, update, profiles, disabled, onEditProfiles }: Props) {
  return (
    <Section title="Etiquetado">
      <div className="space-y-2">
        <RichSelect
          aria-label="Perfil de etiquetado"
          value={settings.profileId ?? NO_PROFILE}
          options={profileOptions(profiles)}
          disabled={disabled}
          onChange={(v) => update({ profileId: v === NO_PROFILE ? null : v })}
        />
        <Button variant="link" size="xs" className="h-auto px-1" onClick={onEditProfiles}>
          Editar reglas
        </Button>
      </div>
    </Section>
  );
}

function SafetySection({ settings, update, disabled }: Pick<Props, "settings" | "update" | "disabled">) {
  return (
    <Section title="Al extraer">
      <div className="space-y-3">
        <RichSelect aria-label="Si el archivo ya existe" value={settings.conflict} options={CONFLICTS} disabled={disabled} onChange={(v) => update({ conflict: v as Conflict })} />
      <Group>
        <Row label="Mover los zips" hint="A la carpeta «procesados», sin borrar nada.">
          <Switch aria-label="Mover los zips originales a procesados" checked={settings.moveOriginals} disabled={disabled} onCheckedChange={(moveOriginals) => update({ moveOriginals })} />
        </Row>
      </Group>
      </div>
    </Section>
  );
}

export function SettingsPanel(props: Props) {
  return (
    <div className="space-y-6">
      <BatchFolderSection settings={props.settings} update={props.update} disabled={props.disabled} />
      <TaggingSection {...props} />
      <SafetySection settings={props.settings} update={props.update} disabled={props.disabled} />
    </div>
  );
}
