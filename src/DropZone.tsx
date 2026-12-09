import { FileArchive, FolderSearch } from "lucide-react";
import { pickFolder, pickZips } from "./api";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

type Add = (paths: string[]) => void;

async function addFiles(onAdd: Add) {
  onAdd(await pickZips());
}

async function addFolder(onAdd: Add) {
  const dir = await pickFolder("Carpeta con archivos ZIP");
  if (dir) onAdd([dir]);
}

/** Zona vacía: todo el recuadro abre el explorador, y también se puede arrastrar y soltar. */
export function DropZone({ over, onAdd }: { over: boolean; onAdd: Add }) {
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  return (
    <Empty
      role="button"
      tabIndex={0}
      aria-label="Elegir archivos ZIP o soltarlos aquí"
      onClick={() => addFiles(onAdd)}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), addFiles(onAdd))}
      className={cn(
        "m-6 w-auto min-w-0 flex-1 cursor-pointer rounded-2xl border-2 border-dashed outline-none transition-colors duration-200 max-[900px]:m-4",
        "hover:border-primary/50 hover:bg-primary/[0.03] focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/40",
        over && "border-solid border-primary bg-primary/5",
      )}
    >
      <EmptyHeader>
        <EmptyMedia variant="icon" className={cn("size-16 rounded-2xl bg-primary/10 text-primary transition-transform", over ? "-translate-y-1 scale-110" : "animate-float")}>
          <FileArchive className="size-8" />
        </EmptyMedia>
        <EmptyTitle className="text-lg">{over ? "Suelta para agregar" : "Arrastra tus ZIP aquí"}</EmptyTitle>
        <EmptyDescription>
          O haz clic en cualquier parte de este recuadro para buscarlos en el explorador. Acepta .zip, .7z y .rar. Si sueltas una carpeta, se buscarán los que contenga.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="lg" onClick={stop(() => addFiles(onAdd))}>
            <FileArchive /> Buscar archivos
          </Button>
          <Button size="lg" variant="outline" onClick={stop(() => addFolder(onAdd))}>
            <FolderSearch /> Elegir carpeta
          </Button>
        </div>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          o pulsa
          <KbdGroup>
            <Kbd>Ctrl</Kbd>
            <Kbd>O</Kbd>
          </KbdGroup>
        </span>
      </EmptyContent>
    </Empty>
  );
}
