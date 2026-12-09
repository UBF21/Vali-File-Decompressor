import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { pickFolder, pickZips } from "./api";
import { BatchView } from "./BatchView";
import { CommandMenu } from "./CommandMenu";
import { DocsView } from "./DocsView";
import { HistoryView } from "./HistoryView";
import { useBatch } from "./hooks";
import { useViewTransition } from "./hooks/use-view-transition";
import { Onboarding } from "./Onboarding";
import { ProfilesView } from "./ProfilesView";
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
  // Los fallos de lectura o escritura de los datos no deben ser silenciosos: el usuario cree que se guardó.
  useEffect(() => {
    if (data.error) toast.error(data.error, { duration: Infinity });
  }, [data.error]);
  useEffect(() => {
    if (data.notice) toast.warning(data.notice, { duration: Infinity });
  }, [data.notice]);
  const batch = useBatch({ settings: data.settings, profile: data.profile, onFinished: data.recordFinished });
  const canStart = batch.phase === "idle" && batch.rows.some((r) => !r.error) && data.settings.destination.trim() !== "";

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
              <BatchView settings={data.settings} updateSettings={data.updateSettings} profiles={data.profiles} profile={data.profile} batch={batch} lastEntry={data.lastEntry} editProfiles={editProfiles} />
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
        onStart={() => batch.start()}
        onReset={batch.reset}
        onSelectProfile={(id) => data.updateSettings({ profileId: id })}
        onTrySample={trySample}
        onShowWelcome={() => setWelcomeForced(true)}
      />
      {showWelcome && <Onboarding open destination={data.settings.destination} onPickDestination={pickDestination} onFinish={finishWelcome} />}
    </SidebarProvider>
  );
}
