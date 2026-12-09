import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api, onFinished, onProgress } from "./api";
import type {
  Finished,
  JobConfig,
  PreviewRow,
  Profile,
  Progress,
  Settings,
} from "./types";

type StoreName = "history" | "profiles" | "settings";

/** Los fallos de lectura o escritura de los datos no deben ser silenciosos: el usuario cree que se guardó. Se avisa en el
 *  momento, sin pasar por estado, para que dos fallos a la vez o el mismo fallo repetido se muestren siempre. */
const reportStoreProblem = (message: string, severity: "error" | "warning") =>
  // El id es el propio mensaje: repetir el mismo fallo (o el doble efecto de StrictMode) actualiza el toast en lugar de apilar otro.
  toast[severity](message, { id: message, duration: Infinity });

/** Estado persistido en el directorio de datos de la app (JSON). */
export function useStore<T>(name: StoreName, initial: T) {
  const ref = useRef<T>(initial);
  const [value, setValue] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  // Si la lectura falló no se sabe qué hay en disco: no se guarda nada encima hasta reiniciar.
  const loadFailed = useRef(false);

  useEffect(() => {
    let alive = true;
    api
      .loadStore<T>(name)
      .then(({ data, notice: moved }) => {
        // El aviso se da aunque el efecto ya se haya limpiado (StrictMode en desarrollo lo ejecuta dos veces): el
        // archivo dañado se aparta en la primera carga y la segunda ya no lo vería.
        if (moved) reportStoreProblem(moved, "warning");
        if (!alive) return;
        if (data !== null) {
          ref.current = data;
          setValue(data);
        }
      })
      .catch((e) => {
        loadFailed.current = true;
        reportStoreProblem(String(e), "error");
      })
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [name]);

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const v = typeof next === "function" ? (next as (p: T) => T)(ref.current) : next;
      ref.current = v;
      setValue(v);
      if (loadFailed.current) {
        reportStoreProblem(`No se guardaron los cambios de ${name}: no se pudo leer el archivo existente y no se sobrescribe. Reinicia la aplicación.`, "error");
        return;
      }
      api.saveStore(name, v).catch((e) => reportStoreProblem(`No se pudo guardar ${name}: ${e}`, "error"));
    },
    [name],
  );

  return { value, set, ready };
}

export type Phase = "idle" | "running" | "finished";
export type Batch = ReturnType<typeof useBatch>;

interface BatchOptions {
  settings: Settings;
  profile: Profile | null;
  onFinished: (finished: Finished, rows: PreviewRow[]) => void;
}

export function useBatch({ settings, profile, onFinished: notifyFinished }: BatchOptions) {
  const [paths, setPaths] = useState<string[]>([]);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [targets, setTargets] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [finished, setFinished] = useState<Finished | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const dismissError = useCallback(() => setError(null), []);

  const config: JobConfig = useMemo(
    () => ({
      destination: settings.destination,
      batchFolder: settings.batchFolder,
      batchName: settings.batchName.trim() || null,
      layout: settings.layout,
      conflict: settings.conflict,
      rules: profile?.rules ?? [],
      fallbackFolder: profile?.fallbackFolder ?? "",
      moveOriginals: settings.moveOriginals,
    }),
    [settings, profile],
  );

  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const notifyRef = useRef(notifyFinished);
  notifyRef.current = notifyFinished;

  // La vista previa se recalcula al cambiar la lista o la configuración.
  // Una vez iniciada la extracción se congela: los originales pueden haberse movido.
  useEffect(() => {
    if (phase !== "idle") return;
    if (paths.length === 0) {
      setRows((prev) => (prev.length === 0 ? prev : []));
      setPreviewing(false);
      return;
    }
    let alive = true;
    setPreviewing(true);
    const timer = setTimeout(() => {
      api
        .previewZips(paths, config)
        .then((r) => alive && setRows(r))
        .catch((e) => alive && setError(String(e)))
        .finally(() => alive && setPreviewing(false));
    }, 150);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [paths, config, phase]);

  useEffect(() => {
    const subs = [
      onProgress((p) => setProgress((prev) => ({ ...prev, [p.path]: p }))),
      onFinished((f) => {
        setFinished(f);
        setPhase("finished");
        notifyRef.current(f, rowsRef.current);
      }),
    ];
    return () => {
      subs.forEach((s) => s.then((unlisten) => unlisten()));
    };
  }, []);

  const reset = useCallback(() => {
    setPaths([]);
    setRows([]);
    setPasswords({});
    setProgress({});
    setTargets([]);
    setFinished(null);
    setPhase("idle");
  }, []);

  const addPaths = useCallback(
    async (raw: string[]) => {
      if (phase === "running" || raw.length === 0) return;
      try {
        const zips = await api.expandPaths(raw);
        if (zips.length === 0) {
          setError("No se encontraron archivos .zip, .7z ni .rar en lo que seleccionaste.");
          return;
        }
        setError(null);
        if (phase === "finished") reset();
        setPaths((prev) => Array.from(new Set([...prev, ...zips])));
      } catch (e) {
        setError(String(e));
      }
    },
    [phase, reset],
  );

  const removePath = useCallback((path: string) => {
    setPaths((prev) => prev.filter((p) => p !== path));
    setPasswords((prev) => {
      const { [path]: _removed, ...rest } = prev;
      return rest;
    });
  }, []);

  const setPassword = useCallback((path: string, value: string) => {
    setPasswords((prev) => ({ ...prev, [path]: value }));
  }, []);

  const start = useCallback(
    (only?: string[]) => {
      const list = only ?? rowsRef.current.filter((r) => !r.error).map((r) => r.path);
      if (list.length === 0) return;
      setError(null);
      setTargets(list);
      setFinished(null);
      setProgress((prev) => {
        const next = { ...prev };
        list.forEach((p) => delete next[p]);
        return next;
      });
      setPhase("running");
      api.startExtract(list, config, passwords).catch((e) => {
        setError(String(e));
        setPhase(finished ? "finished" : "idle");
      });
    },
    [config, passwords, finished],
  );

  const cancel = useCallback(() => {
    api.cancelExtract().catch((e) => setError(String(e)));
  }, []);

  return {
    config,
    paths,
    rows,
    passwords,
    progress,
    targets,
    phase,
    finished,
    error,
    previewing,
    dismissError,
    addPaths,
    removePath,
    setPassword,
    start,
    cancel,
    reset,
  };
}
