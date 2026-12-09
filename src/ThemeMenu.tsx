import { Monitor, Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface ThemeOption {
  value: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Miniatura fija del tema: muestra cómo se verá, sin depender del tema activo. */
  swatch: string;
}

const OPTIONS: ThemeOption[] = [
  { value: "system", label: "Automático", description: "Sigue a tu sistema", icon: Monitor, swatch: "bg-[linear-gradient(135deg,#f8fafc_50%,#0f172a_50%)] text-slate-500" },
  { value: "light", label: "Claro", description: "Fondo blanco para el día", icon: Sun, swatch: "bg-[#f8fafc] text-amber-500" },
  { value: "dark", label: "Oscuro", description: "Descansa la vista", icon: Moon, swatch: "bg-[#0f172a] text-sky-300" },
];

function Option({ option }: { option: ThemeOption }) {
  const Icon = option.icon;
  return (
    <DropdownMenuRadioItem value={option.value} className="gap-3 rounded-lg py-2 pr-9 pl-2">
      <span className={cn("grid h-9 w-12 shrink-0 place-items-center rounded-md border shadow-xs", option.swatch)}>
        <Icon className="size-4" />
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="font-medium">{option.label}</span>
        <span className="text-xs text-muted-foreground">{option.description}</span>
      </span>
    </DropdownMenuRadioItem>
  );
}

/** Selector de apariencia del pie del menú lateral. */
export function ThemeMenu() {
  const { theme = "system", setTheme } = useTheme();
  const current = OPTIONS.find((o) => o.value === theme) ?? OPTIONS[0];
  const Icon = current.icon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label="Apariencia" className="justify-start gap-2 text-muted-foreground group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0">
          <Icon />
          <span className="group-data-[collapsible=icon]:hidden">Apariencia</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-72 p-1.5">
        <DropdownMenuLabel className="flex items-center gap-1.5">
          <Palette className="size-3.5" /> Apariencia
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
          {OPTIONS.map((o) => (
            <Option key={o.value} option={o} />
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
