import { useEffect, useState } from "react";

/** Devuelve true durante `ms` cada vez que cambia `view`, para mostrar un esqueleto mientras entra la nueva vista. */
export function useViewTransition<T>(view: T, ms = 380): boolean {
  const [settled, setSettled] = useState(view);
  useEffect(() => {
    if (settled === view) return;
    const id = setTimeout(() => setSettled(view), ms);
    return () => clearTimeout(id);
  }, [view, settled, ms]);
  return settled !== view;
}
