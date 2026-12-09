import { useEffect, useRef } from "react";

/** Una acción por combinación en minúsculas: "ctrl+o", "ctrl+enter", "ctrl+1". */
export type ShortcutMap = Record<string, () => void>;

export function comboOf(e: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "key">): string | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  return `ctrl+${e.shiftKey ? "shift+" : ""}${e.key.toLowerCase()}`;
}

/** Atajos de teclado globales mientras el componente está montado. */
export function useShortcuts(map: ShortcutMap) {
  const ref = useRef(map);
  ref.current = map;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = ref.current[comboOf(e) ?? ""];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
