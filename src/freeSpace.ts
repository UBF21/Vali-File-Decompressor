import { useEffect, useState } from "react";
import { api } from "./api";
import type { PreviewRow } from "./types";

/** Lo que falta en el destino: cuánto hace falta para descomprimir el lote y cuánto hay libre. */
export interface Shortfall {
  needed: number;
  free: number;
}

/**
 * Compara lo que declaran descomprimido los archivos del lote con el espacio libre del destino. `null` si caben o si
 * no se sabe cuánto hay libre (en ese caso no se avisa de nada). Es aproximado, igual que la comprobación del motor.
 */
export function spaceShortfall(rows: PreviewRow[], free: number | null): Shortfall | null {
  if (free === null) return null;
  const needed = rows.filter((r) => !r.error).reduce((sum, r) => sum + r.uncompressedBytes, 0);
  return needed > free ? { needed, free } : null;
}

/**
 * Espacio libre del destino mientras hay un lote por revisar. Se vuelve a medir al cambiar el destino o al aparecer el
 * primer archivo; no cuesta nada notable (una llamada al sistema), así que no hay indicador de carga. Si no se puede
 * medir devuelve `null` y la interfaz no avisa: el motor vuelve a comprobarlo antes de cada archivo.
 */
export function useFreeSpace(destination: string, active: boolean): number | null {
  const [free, setFree] = useState<number | null>(null);
  useEffect(() => {
    if (!active || destination.trim() === "") {
      setFree(null);
      return;
    }
    let alive = true;
    api
      .freeSpace(destination)
      .then((bytes) => alive && setFree(bytes))
      .catch((e) => {
        console.error("no se pudo medir el espacio libre", e);
        if (alive) setFree(null);
      });
    return () => {
      alive = false;
    };
  }, [destination, active]);
  return free;
}
