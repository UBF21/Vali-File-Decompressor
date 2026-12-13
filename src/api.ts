import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { Finished, JobConfig, LabelTest, PreviewRow, Progress, Rule, SampleSet } from "./types";

/** Lo que devuelve la carga de un almacén: los datos y, si se apartó un archivo dañado, el aviso para el usuario. */
export interface LoadedStore<T> {
  data: T | null;
  notice: string | null;
}

export const api = {
  loadStore: <T>(name: "history" | "profiles" | "settings") =>
    invoke<LoadedStore<T>>("load_store", { name }),
  saveStore: (name: "history" | "profiles" | "settings", data: unknown) =>
    invoke<void>("save_store", { name, data }),
  validatePattern: (pattern: string) => invoke<void>("validate_pattern", { pattern }),
  testLabel: (name: string, rules: Rule[], fallback: string) =>
    invoke<LabelTest>("test_label", { name, rules, fallback }),
  expandPaths: (paths: string[]) => invoke<string[]>("expand_paths", { paths }),
  previewZips: (items: string[], config: JobConfig) =>
    invoke<PreviewRow[]>("preview_zips", { items, config }),
  freeSpace: (path: string) => invoke<number | null>("free_space", { path }),
  createSampleZips: () => invoke<SampleSet>("create_sample_zips"),
  startExtract: (items: string[], config: JobConfig, passwords: Record<string, string>) =>
    invoke<void>("start_extract", { request: { items, config, passwords } }),
  cancelExtract: () => invoke<void>("cancel_extract"),
  exportText: (path: string, content: string) => invoke<void>("export_text", { path, content }),
  openFolder: (path: string) => invoke<void>("open_folder", { path }),
};

export const onProgress = (cb: (p: Progress) => void): Promise<UnlistenFn> =>
  listen<Progress>("extract-progress", (e) => cb(e.payload));

export const onFinished = (cb: (f: Finished) => void): Promise<UnlistenFn> =>
  listen<Finished>("extract-finished", (e) => cb(e.payload));

/** Archivos o carpetas soltados sobre la ventana. */
export const onDrop = (
  hover: (over: boolean) => void,
  drop: (paths: string[]) => void,
): Promise<UnlistenFn> =>
  getCurrentWebview().onDragDropEvent((event) => {
    const { type } = event.payload;
    if (type === "enter" || type === "over") hover(true);
    else if (type === "leave") hover(false);
    else if (type === "drop") {
      hover(false);
      drop(event.payload.paths);
    }
  });

export const pickZips = async (): Promise<string[]> => {
  const r = await open({ multiple: true, filters: [{ name: "Archivos comprimidos (ZIP, 7z, RAR)", extensions: ["zip", "7z", "rar"] }] });
  return r ?? [];
};

export const pickFolder = async (title: string): Promise<string | null> =>
  open({ directory: true, multiple: false, title });

export const pickSavePath = (defaultPath: string): Promise<string | null> =>
  save({ defaultPath, filters: [{ name: "CSV", extensions: ["csv"] }] });
