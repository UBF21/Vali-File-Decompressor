import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ActionBar } from "./ActionBar";
import { DestinationBar } from "./DestinationBar";
import { api, onDrop, pickZips } from "./api";
import { FilesPane } from "./FilesPane";
import type { Shortfall } from "./freeSpace";
import { summarizeBatch } from "./batchSummary";
import type { Batch } from "./hooks";
import { useMedia } from "./hooks/use-media";
import { PageHeader } from "./PageHeader";
import { RunPanel } from "./RunPanel";
import { exportReport } from "./report";
import { ResultBanner } from "./ResultBanner";
import { SettingsPane } from "./SettingsPane";
import { useShortcuts } from "./shortcuts";
import { Steps } from "./Steps";
import type { HistoryEntry, Profile, Settings } from "./types";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";

interface Props {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  profiles: Profile[];
  profile: Profile | null;
  batch: Batch;
  lastEntry: HistoryEntry | null;
  editProfiles: () => void;
  shortfall: Shortfall | null;
  /** Inicia el lote pasando por la confirmación de espacio. */
  requestStart: () => void;
}

function useDropTarget(addPaths: (p: string[]) => void) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const sub = onDrop(setOver, addPaths);
    return () => {
      sub.then((unlisten) => unlisten());
    };
  }, [addPaths]);
  return over;
}

function useErrorToast(error: string | null, dismiss: () => void) {
  useEffect(() => {
    if (!error) return;
    toast.error(error);
    dismiss();
  }, [error, dismiss]);
}

export function BatchView({ settings, updateSettings, profiles, profile, batch, lastEntry, editProfiles, shortfall, requestStart }: Props) {
  const over = useDropTarget(batch.addPaths);
  const narrow = useMedia("(max-width: 900px)");
  const [settingsOpen, setSettingsOpen] = useState(true);
  const s = summarizeBatch(batch.rows, batch.progress, batch.targets, batch.passwords);
  const running = batch.phase === "running";
  const destinationMissing = settings.destination.trim() === "";
  const canStart = batch.phase === "idle" && s.valid.length > 0 && !destinationMissing;

  useErrorToast(batch.error, batch.dismissError);
  useShortcuts({
    "ctrl+o": async () => !running && batch.addPaths(await pickZips()),
    "ctrl+enter": () => canStart && requestStart(),
  });

  const exportLast = async () => {
    if (!lastEntry) return;
    try {
      if (await exportReport(lastEntry)) toast.success("Reporte guardado");
    } catch (e) {
      toast.error(`No se pudo guardar el reporte: ${e}`);
    }
  };
  const openBatch = () => {
    if (batch.finished) api.openFolder(batch.finished.batchRoot).catch((e) => toast.error(String(e)));
  };

  return (
    <>
      <PageHeader title="Nuevo lote" description="Elige los zips, revisa dónde quedará cada uno y extrae.">
        <Steps phase={batch.phase} hasRows={batch.rows.length > 0} />
      </PageHeader>

      {batch.phase === "finished" && batch.finished && (
        <ResultBanner finished={batch.finished} progress={batch.progress} pendingPasswords={s.pending.length} />
      )}

      {running && <RunPanel overall={s.overall} completed={s.completed} total={batch.targets.length} progress={batch.progress} />}

      <DestinationBar settings={settings} update={updateSettings} disabled={running} settingsOpen={settingsOpen} onToggleSettings={() => setSettingsOpen((o) => !o)} />

      <ResizablePanelGroup key={`${narrow ? "v" : "h"}-${settingsOpen}`} orientation={narrow ? "vertical" : "horizontal"} className="min-h-0 flex-1 border-t">
        <ResizablePanel defaultSize={settingsOpen ? (narrow ? "62%" : "72%") : "100%"} minSize="40%" className="flex min-h-0 flex-col">
          <FilesPane batch={batch} settings={settings} profile={profile} over={over} encryptedCount={s.encrypted.length} />
        </ResizablePanel>
        {settingsOpen && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={narrow ? "38%" : "28%"} minSize={narrow ? "20%" : "260px"} maxSize={narrow ? "50%" : "420px"} className="min-h-0">
              {/* El panel redimensionable fija overflow:auto en línea; el recorte va en este contenedor. */}
              <div className="h-full min-w-0 overflow-clip">
                <SettingsPane settings={settings} update={updateSettings} profiles={profiles} disabled={running} onEditProfiles={editProfiles} />
              </div>
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>

      <ActionBar
        phase={batch.phase}
        rows={batch.rows}
        destinationMissing={destinationMissing}
        shortfall={shortfall}
        missingPassword={s.missingPassword.length}
        completed={s.completed}
        total={batch.targets.length}
        overall={s.overall}
        pending={s.pending.length}
        canRetry={s.pending.some((r) => batch.passwords[r.path])}
        canExport={lastEntry !== null}
        onStart={requestStart}
        onCancel={batch.cancel}
        onRetry={() => batch.start(s.pending.map((r) => r.path))}
        onExport={exportLast}
        onOpen={openBatch}
        onReset={batch.reset}
      />
    </>
  );
}
