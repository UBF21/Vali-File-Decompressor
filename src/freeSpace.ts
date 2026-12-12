import { useCallback, useEffect, useState } from "react";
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
export function spaceShortfall(rows: PreviewRow[], free: number | null, passwords: Record<string, string> = {}): Shortfall | null {
  if (free === null) return null;
  // Los dañados y los cifrados sin contraseña no se extraen, así que no ocupan espacio.
  const needed = rows
    .filter((r) => !r.error && !(r.encrypted && !passwords[r.path]))
    .reduce((sum, r) => sum + r.uncompressedBytes, 0);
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
    // El valor del destino anterior no vale para el nuevo: hasta que llegue la medición no se sabe.
    setFree(null);
    if (!active || destination.trim() === "") return;
    let alive = true;
    api
      .freeSpace(destination)
      .then((bytes) => {
        if (bytes === null) console.warn("el sistema no informa el espacio libre de", destination);
        if (alive) setFree(bytes);
      })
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

interface GuardInput {
  rows: PreviewRow[];
  passwords: Record<string, string>;
  destination: string;
  /** Hay un lote por revisar y se puede iniciar. */
  idle: boolean;
  start: () => void;
}

/**
 * Pone la confirmación de espacio delante de CUALQUIER forma de iniciar el lote (botón, Ctrl+Enter, paleta de
 * comandos): todas deben llamar a `requestStart`. Si no cabe, abre el diálogo; si cabe, inicia sin más.
 */
export function useSpaceGuard({ rows, passwords, destination, idle, start }: GuardInput) {
  const free = useFreeSpace(destination, idle && rows.length > 0);
  const shortfall = spaceShortfall(rows, free, passwords);
  const [confirming, setConfirming] = useState(false);
  // Si el faltante desaparece con el diálogo abierto (otro destino, un archivo menos), no debe reabrirse solo después.
  useEffect(() => {
    if (!shortfall) setConfirming(false);
  }, [shortfall]);
  const requestStart = useCallback(() => (shortfall ? setConfirming(true) : start()), [shortfall, start]);
  return { shortfall, confirming, setConfirming, requestStart };
}
