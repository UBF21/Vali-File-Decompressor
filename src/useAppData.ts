import { useCallback, useMemo, useState } from "react";
import { uid } from "./format";
import { useStore } from "./hooks";
import type { Finished, HistoryEntry, PreviewRow, Profile, Settings } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  destination: "",
  batchFolder: true,
  batchName: "",
  layout: "perZip",
  conflict: "rename",
  moveOriginals: false,
  profileId: null,
  onboarded: false,
};

const HISTORY_LIMIT = 100;

const fileNameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;

export function buildEntry(f: Finished, rows: PreviewRow[]): HistoryEntry {
  const byPath = new Map(rows.map((r) => [r.path, r]));
  const extracted = new Set(f.results.map((r) => r.path));
  // Los archivos dañados se descartan en la vista previa y nunca llegan al motor: se registran aquí.
  const rejected = rows
    .filter((r) => r.error && !extracted.has(r.path))
    .map((r) => ({ path: r.path, status: "error" as const, files: 0, skipped: 0, message: r.error, outDir: null }));
  return {
    id: uid(),
    date: new Date().toISOString(),
    batchRoot: f.batchRoot,
    cancelled: f.cancelled,
    results: [...f.results, ...rejected].map((r) => {
      const row = byPath.get(r.path);
      return {
        ...r,
        fileName: row?.fileName ?? fileNameOf(r.path),
        label: row?.label.replace(/\\/g, "/") ?? "",
      };
    }),
  };
}

/** Configuración, perfiles e historial persistidos, más el último lote terminado. */
export function useAppData() {
  const settingsStore = useStore<Settings>("settings", DEFAULT_SETTINGS);
  const profilesStore = useStore<Profile[]>("profiles", []);
  const historyStore = useStore<HistoryEntry[]>("history", []);
  const [lastEntry, setLastEntry] = useState<HistoryEntry | null>(null);

  // Referencias estables: useBatch recalcula la vista previa cuando cambian.
  const settings: Settings = useMemo(
    () => ({ ...DEFAULT_SETTINGS, ...settingsStore.value }),
    [settingsStore.value],
  );
  const profiles = profilesStore.value;
  const profile = useMemo(
    () => profiles.find((p) => p.id === settings.profileId) ?? null,
    [profiles, settings.profileId],
  );

  const setSettings = settingsStore.set;
  const updateSettings = useCallback(
    (patch: Partial<Settings>) => setSettings((prev) => ({ ...DEFAULT_SETTINGS, ...prev, ...patch })),
    [setSettings],
  );

  const setHistory = historyStore.set;
  const recordFinished = useCallback(
    (f: Finished, rows: PreviewRow[]) => {
      const entry = buildEntry(f, rows);
      setLastEntry(entry);
      setHistory((prev) => [entry, ...prev].slice(0, HISTORY_LIMIT));
    },
    [setHistory],
  );

  return {
    settings,
    updateSettings,
    profile,
    profiles,
    setProfiles: profilesStore.set,
    history: historyStore.value,
    clearHistory: () => setHistory([]),
    lastEntry,
    recordFinished,
    ready: settingsStore.ready && profilesStore.ready && historyStore.ready,
    error: settingsStore.error ?? profilesStore.error ?? historyStore.error,
    notice: settingsStore.notice ?? profilesStore.notice ?? historyStore.notice,
  };
}
