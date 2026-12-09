import { FolderOpen, FolderTree, Layers, SlidersHorizontal } from "lucide-react";
import { pickFolder } from "./api";
import type { Layout, Settings } from "./types";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface Props {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  disabled: boolean;
  settingsOpen: boolean;
  onToggleSettings: () => void;
}

const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

function DestinationButton({ settings, update, disabled }: Pick<Props, "settings" | "update" | "disabled">) {
  const empty = settings.destination.trim() === "";
  const choose = async () => {
    const dir = await pickFolder("Carpeta donde se guardará el contenido");
    if (dir) update({ destination: dir });
  };
  return (
    <Button
      variant="outline"
      disabled={disabled}
      onClick={choose}
      className={cn("h-12 min-w-64 flex-1 justify-start gap-3 rounded-xl bg-card px-3 text-left font-normal", empty && "border-dashed")}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <FolderOpen className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="text-xs text-muted-foreground">Guardar en</span>
        <span className="truncate font-medium" title={settings.destination}>
          {empty ? "Elegir carpeta destino" : `${baseName(settings.destination)} — ${settings.destination}`}
        </span>
      </span>
      <span className="text-xs font-medium text-primary">{empty ? "Elegir" : "Cambiar"}</span>
    </Button>
  );
}

function LayoutToggle({ settings, update, disabled }: Pick<Props, "settings" | "update" | "disabled">) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={0}
      aria-label="Cómo ordenar el contenido"
      value={settings.layout}
      disabled={disabled}
      onValueChange={(v) => v && update({ layout: v as Layout })}
      className="h-12 rounded-xl bg-card"
    >
      <ToggleGroupItem value="perZip" className="h-full gap-2 px-4">
        <FolderTree /> <span className="max-[1100px]:hidden">Carpeta por zip</span>
      </ToggleGroupItem>
      <ToggleGroupItem value="merged" className="h-full gap-2 px-4">
        <Layers /> <span className="max-[1100px]:hidden">Todo junto</span>
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

/** Barra de ruta: dónde se guardará y cómo se ordenará, siempre a la vista; el resto de opciones va en el panel. */
export function DestinationBar({ settings, update, disabled, settingsOpen, onToggleSettings }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t px-8 py-3 max-[900px]:px-4">
      <DestinationButton settings={settings} update={update} disabled={disabled} />
      <LayoutToggle settings={settings} update={update} disabled={disabled} />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant={settingsOpen ? "secondary" : "outline"} size="icon-lg" className="size-12 rounded-xl" aria-pressed={settingsOpen} aria-label="Mostrar u ocultar los ajustes" onClick={onToggleSettings}>
            <SlidersHorizontal />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{settingsOpen ? "Ocultar ajustes" : "Mostrar ajustes"}</TooltipContent>
      </Tooltip>
    </div>
  );
}
