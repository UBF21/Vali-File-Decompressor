import { BookOpen, FilePlus2, FolderInput, FolderPlus, History, Moon, Play, PlayCircle, RotateCcw, Sparkles, Sun, Tags } from "lucide-react";
import { useTheme } from "next-themes";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import type { View } from "./Sidebar";
import type { Profile } from "./types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profiles: Profile[];
  canStart: boolean;
  onNavigate: (view: View) => void;
  onAddFiles: () => void;
  onAddFolder: () => void;
  onStart: () => void;
  onReset: () => void;
  onSelectProfile: (id: string | null) => void;
  onTrySample: () => void;
  onShowWelcome: () => void;
}

/** Paleta de comandos (Ctrl+K): lo más usado a un par de teclas de distancia. */
export function CommandMenu(p: Props) {
  const { setTheme } = useTheme();
  const run = (action: () => void) => () => {
    p.onOpenChange(false);
    action();
  };

  return (
    <CommandDialog open={p.open} onOpenChange={p.onOpenChange} title="Paleta de comandos" description="Busca una acción o una sección">
      <CommandInput placeholder="¿Qué quieres hacer?" />
      <CommandList>
        <CommandEmpty>No hay resultados.</CommandEmpty>
        <CommandGroup heading="Lote">
          <CommandItem onSelect={run(p.onAddFiles)}>
            <FilePlus2 /> Agregar archivos ZIP <CommandShortcut>Ctrl O</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={run(p.onAddFolder)}>
            <FolderPlus /> Agregar una carpeta
          </CommandItem>
          {p.canStart && (
            <CommandItem onSelect={run(p.onStart)}>
              <Play /> Extraer ahora <CommandShortcut>Ctrl ↵</CommandShortcut>
            </CommandItem>
          )}
          <CommandItem onSelect={run(p.onReset)}>
            <RotateCcw /> Empezar un lote nuevo
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Ir a">
          <CommandItem onSelect={run(() => p.onNavigate("batch"))}>
            <FolderInput /> Nuevo lote <CommandShortcut>Ctrl 1</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={run(() => p.onNavigate("history"))}>
            <History /> Historial <CommandShortcut>Ctrl 2</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={run(() => p.onNavigate("profiles"))}>
            <Tags /> Perfiles de etiquetado <CommandShortcut>Ctrl 3</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={run(() => p.onNavigate("docs"))}>
            <BookOpen /> Ayuda y documentación <CommandShortcut>Ctrl 4</CommandShortcut>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Aprender">
          <CommandItem onSelect={run(p.onTrySample)}>
            <PlayCircle /> Probar con un ejemplo
          </CommandItem>
          <CommandItem onSelect={run(p.onShowWelcome)}>
            <Sparkles /> Ver la bienvenida
          </CommandItem>
        </CommandGroup>
        {p.profiles.length > 0 && (
          <CommandGroup heading="Usar perfil">
            {p.profiles.map((profile) => (
              <CommandItem key={profile.id} onSelect={run(() => p.onSelectProfile(profile.id))}>
                <Tags /> {profile.name}
              </CommandItem>
            ))}
            <CommandItem onSelect={run(() => p.onSelectProfile(null))}>
              <Tags /> Sin etiquetas
            </CommandItem>
          </CommandGroup>
        )}
        <CommandSeparator />
        <CommandGroup heading="Apariencia">
          <CommandItem onSelect={run(() => setTheme("light"))}>
            <Sun /> Tema claro
          </CommandItem>
          <CommandItem onSelect={run(() => setTheme("dark"))}>
            <Moon /> Tema oscuro
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
