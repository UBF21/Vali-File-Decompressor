import { ChevronDown, FilePlus2, FolderSearch, Plus } from "lucide-react";
import { pickFolder, pickZips } from "./api";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";

interface OptionProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  shortcut?: string;
  onSelect: () => void;
}

function Option({ icon, title, description, shortcut, onSelect }: OptionProps) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="items-start gap-3 rounded-lg p-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="font-medium">{title}</span>
        <span className="mt-0.5 text-xs text-pretty text-muted-foreground">{description}</span>
      </span>
      {shortcut && <Kbd className="mt-0.5">{shortcut}</Kbd>}
    </DropdownMenuItem>
  );
}

/** Menú «Agregar» de la barra de la lista: archivos sueltos o una carpeta completa. */
export function AddMenu({ onAdd }: { onAdd: (paths: string[]) => void }) {
  const addFiles = async () => onAdd(await pickZips());
  const addFolder = async () => {
    const dir = await pickFolder("Carpeta con archivos ZIP");
    if (dir) onAdd([dir]);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Plus /> Agregar <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-1.5">
        <DropdownMenuLabel>Agregar al lote</DropdownMenuLabel>
        <Option icon={<FilePlus2 className="size-4" />} title="Archivos comprimidos" description="Elige uno o varios archivos .zip, .7z o .rar." shortcut="Ctrl O" onSelect={addFiles} />
        <Option icon={<FolderSearch className="size-4" />} title="Una carpeta completa" description="Busca los .zip, .7z y .rar que contenga, también en subcarpetas." onSelect={addFolder} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
