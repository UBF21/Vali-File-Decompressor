import { FilePlus2, ListTree, Table2 } from "lucide-react";
import { useMemo, useState } from "react";
import { AddMenu } from "./AddMenu";
import { DropZone } from "./DropZone";
import { FileTable } from "./FileTable";
import { FolderTree } from "./FolderTree";
import { formatBytes, plural } from "./format";
import type { Batch } from "./hooks";
import { StatsStrip } from "./StatsStrip";
import { buildTree, defaultBatchName } from "./tree";
import type { Profile, Settings } from "./types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Props {
  batch: Batch;
  settings: Settings;
  profile: Profile | null;
  over: boolean;
  encryptedCount: number;
}

const baseName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? "Destino";

function BulkPassword({ onApply }: { onApply: (value: string) => void }) {
  const [value, setValue] = useState("");
  const apply = () => value && onApply(value);
  return (
    <div className="flex items-center gap-2 max-[1100px]:hidden">
      <Input
        type="password"
        autoComplete="off"
        className="h-8 w-44"
        placeholder="Contraseña común"
        aria-label="Contraseña común para los archivos cifrados"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && apply()}
      />
      <Button variant="outline" size="sm" onClick={apply} disabled={!value}>
        Aplicar
      </Button>
    </div>
  );
}

function Toolbar({ batch, encryptedCount, running }: { batch: Batch; encryptedCount: number; running: boolean }) {
  const total = batch.rows.reduce((sum, r) => sum + r.sizeBytes, 0);
  const applyAll = (pw: string) => batch.rows.filter((r) => r.encrypted && !r.error).forEach((r) => batch.setPassword(r.path, pw));
  return (
    <div className="flex flex-wrap items-center gap-3 border-b px-6 py-3 max-[900px]:px-4">
      <TabsList>
        <TabsTrigger value="files" className="gap-2">
          <Table2 /> Archivos
        </TabsTrigger>
        <TabsTrigger value="tree" className="gap-2">
          <ListTree /> Estructura
        </TabsTrigger>
      </TabsList>
      <span className="text-xs text-muted-foreground tabular-nums max-[1100px]:hidden">
        {plural(batch.rows.length, "zip", "zips")} · {formatBytes(total)}
      </span>
      <div className="ml-auto flex items-center gap-2">
        {encryptedCount > 0 && !running && <BulkPassword onApply={applyAll} />}
        {!running && <AddMenu onAdd={batch.addPaths} />}
        {!running && (
          <Button variant="ghost" size="sm" onClick={batch.reset}>
            Vaciar
          </Button>
        )}
      </div>
    </div>
  );
}

/** Aviso a pantalla completa del panel mientras se arrastran archivos encima. */
function DropOverlay() {
  return (
    <div className="pointer-events-none absolute inset-3 z-20 grid animate-rise place-items-center rounded-2xl border-2 border-dashed border-primary bg-card/90 text-center">
      <div className="flex flex-col items-center gap-2">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <FilePlus2 className="size-7" />
        </span>
        <strong className="text-lg">Suelta para agregar al lote</strong>
        <span className="text-xs text-muted-foreground">Archivos .zip, .7z, .rar o carpetas</span>
      </div>
    </div>
  );
}

/** Lista de archivos o vista de estructura, con métricas arriba. Si no hay nada, la zona de arrastre. */
export function FilesPane({ batch, settings, profile, over, encryptedCount }: Props) {
  const running = batch.phase === "running";
  const [tab, setTab] = useState("files");
  const rootName = settings.batchFolder ? settings.batchName.trim() || defaultBatchName() : baseName(settings.destination);
  const tree = useMemo(() => buildTree(rootName, batch.rows, settings.layout === "perZip"), [rootName, batch.rows, settings.layout]);

  if (batch.rows.length === 0 && !batch.previewing) return <DropZone over={over} onAdd={batch.addPaths} />;

  return (
    <Tabs value={tab} onValueChange={setTab} className="@container relative min-h-0 flex-1 gap-0">
      {over && !running && <DropOverlay />}
      <StatsStrip rows={batch.rows} loading={batch.previewing && batch.rows.length === 0} />
      <div className="mt-4 flex min-h-0 flex-1 flex-col border-t">
        <Toolbar batch={batch} encryptedCount={encryptedCount} running={running} />
        <TabsContent value="files" className="min-h-0 flex-1">
          <ScrollArea className="h-full">
            <FileTable
              rows={batch.rows}
              progress={batch.progress}
              passwords={batch.passwords}
              layout={settings.layout}
              profile={profile}
              running={running}
              onPassword={batch.setPassword}
              onRemove={batch.removePath}
            />
          </ScrollArea>
        </TabsContent>
        <TabsContent value="tree" className="min-h-0 flex-1">
          <ScrollArea className="h-full">
            <FolderTree root={tree} destination={settings.destination} />
          </ScrollArea>
        </TabsContent>
      </div>
    </Tabs>
  );
}
