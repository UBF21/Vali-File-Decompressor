import { useCallback } from "react";
import { toast } from "sonner";
import { api } from "./api";
import { uid } from "./format";
import type { Batch } from "./hooks";
import type { Profile, Settings } from "./types";

export const SAMPLE_PROFILE_NAME = "Ejemplo: cliente y mes";

const sampleProfile = (): Profile => ({
  id: uid(),
  name: SAMPLE_PROFILE_NAME,
  fallbackFolder: "Sin clasificar",
  rules: [
    { id: uid(), name: "Por cliente y mes", pattern: String.raw`^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})`, folder: "{cliente}/{anio}-{mes}" },
    { id: uid(), name: "Facturas", pattern: "factura", folder: "Facturas" },
  ],
});

interface Deps {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  profiles: Profile[];
  setProfiles: (next: Profile[] | ((prev: Profile[]) => Profile[])) => void;
  batch: Batch;
  goToBatch: () => void;
}

/** Prepara el lote de práctica: crea los zips, deja listo un perfil de ejemplo y los carga en la lista. */
export function useSample({ settings, updateSettings, profiles, setProfiles, batch, goToBatch }: Deps) {
  const { addPaths, reset, phase } = batch;
  return useCallback(async () => {
    if (phase === "running") {
      toast.error("Espera a que termine la extracción en curso.");
      return;
    }
    try {
      const set = await api.createSampleZips();
      let profile = profiles.find((p) => p.name === SAMPLE_PROFILE_NAME);
      if (!profile) {
        const created = sampleProfile();
        profile = created;
        setProfiles((prev) => [...prev, created]);
      }
      // Solo se propone un destino si el usuario aún no eligió uno: nunca se pisa el suyo.
      updateSettings({ profileId: profile.id, ...(settings.destination.trim() ? {} : { destination: set.destination }) });
      reset();
      goToBatch();
      await addPaths(set.paths);
      toast.info(`${set.encrypted} está cifrado`, { description: `Su contraseña es ${set.password}. Escríbela en su fila para extraerlo.`, duration: 12000, position: "top-right" });
    } catch (e) {
      toast.error(`No se pudo preparar el ejemplo: ${e}`);
    }
  }, [phase, profiles, settings.destination, setProfiles, updateSettings, reset, goToBatch, addPaths]);
}
