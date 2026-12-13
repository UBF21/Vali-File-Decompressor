import { useCallback, useState } from "react";
import { pickFolder, pickZips } from "./api";
import { BatchView } from "./BatchView";
import { CommandMenu } from "./CommandMenu";
import { DocsView } from "./DocsView";
import { useSpaceGuard } from "./freeSpace";
import { HistoryView } from "./HistoryView";
import { useBatch } from "./hooks";
import { useViewTransition } from "./hooks/use-view-transition";
import { Onboarding } from "./Onboarding";
import { ProfilesView } from "./ProfilesView";
import { SpaceWarningDialog } from "./SpaceWarningDialog";
import { ViewSkeleton } from "./ViewSkeleton";
import { shortcutsFor } from "./navigation";
import { AppSidebar, type View } from "./Sidebar";
import { useShortcuts } from "./shortcuts";
import { useAppData } from "./useAppData";
import { useSample } from "./useSample";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

export default function App() {
  const [view, setView] = useState<View>("batch");
  const [selectedProfile, setSelectedProfile] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [welcomeForced, setWelcomeForced] = useState(false);

  // La barra lateral arranca plegada a íconos; se despliega con el botón del encabezado o Ctrl B.
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const loading = useViewTransition(view);
  const data = useAppData();
  const batch = useBatch({ settings: data.settings, profile: data.profile, onFinished: data.recordFinished });
  const canStart = batch.phase === "idle" && batch.rows.some((r) => !r.error) && data.settings.destination.trim() !== "";

  const startBatch = useCallback(() => batch.start(), [batch]);
  const space = useSpaceGuard({ rows: batch.rows, passwords: batch.passwords, destination: data.settings.destination, idle: batch.phase === "idle", start: startBatch });

  const goToBatch = useCallback(() => setView("batch"), []);
  const trySample = useSample({ settings: data.settings, updateSettings: data.updateSettings, profiles: data.profiles, setProfiles: data.setProfiles, batch, goToBatch });
  const showWelcome = welcomeForced || (data.ready && !data.settings.onboarded);
  const finishWelcome = (tryExample: boolean) => {
    data.updateSettings({ onboarded: true });
    setWelcomeForced(false);
    if (tryExample) void trySample();
  };
  const pickDestination = async () => {
    const dir = await pickFolder("Carpeta de destino");
    if (dir) data.updateSettings({ destination: dir });
  };

  useShortcuts({ ...shortcutsFor(setView), "ctrl+k": () => setPaletteOpen((o) => !o) });

  const editProfiles = () => {
    setSelectedProfile(data.settings.profileId);
    setView("profiles");
  };
  const selectProfile = (id: string | null) => {
    setSelectedProfile(id);
    if (id) data.updateSettings({ profileId: id });
  };

  return (
    <SidebarProvider open={sidebarOpen} onOpenChange={setSidebarOpen} className="h-svh min-h-0">
      <AppSidebar view={view} onNavigate={setView} historyCount={data.history.length} profileCount={data.profiles.length} running={batch.phase === "running"} />
      <SidebarInset className="min-h-0 overflow-hidden border bg-card">
        {!data.ready || loading ? (
          <ViewSkeleton view={view} />
        ) : (
          <div key={view} className="flex min-h-0 flex-1 animate-rise flex-col">
            {view === "batch" && (
              <BatchView settings={data.settings} updateSettings={data.updateSettings} profiles={data.profiles} profile={data.profile} batch={batch} lastEntry={data.lastEntry} editProfiles={editProfiles} shortfall={space.shortfall} requestStart={space.requestStart} />
            )}
            {view === "history" && <HistoryView entries={data.history} clear={data.clearHistory} />}
            {view === "docs" && <DocsView onShowWelcome={() => setWelcomeForced(true)} onTrySample={trySample} />}
            {view === "profiles" && <ProfilesView profiles={data.profiles} setProfiles={data.setProfiles} selectedId={selectedProfile} setSelectedId={selectProfile} />}
          </div>
        )}
      </SidebarInset>
      <CommandMenu
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        profiles={data.profiles}
        canStart={canStart}
        onNavigate={setView}
        onAddFiles={async () => batch.addPaths(await pickZips())}
        onAddFolder={async () => {
          const dir = await pickFolder("Carpeta con archivos ZIP");
          if (dir) batch.addPaths([dir]);
        }}
        onStart={space.requestStart}
        onReset={batch.reset}
        onSelectProfile={(id) => data.updateSettings({ profileId: id })}
        onTrySample={trySample}
        onShowWelcome={() => setWelcomeForced(true)}
      />
      <SpaceWarningDialog shortfall={space.shortfall} open={space.confirming} onOpenChange={space.setConfirming} onConfirm={startBatch} />
      {showWelcome && <Onboarding open destination={data.settings.destination} onPickDestination={pickDestination} onFinish={finishWelcome} />}
    </SidebarProvider>
  );
}
