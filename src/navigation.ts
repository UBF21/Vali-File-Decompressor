import type { ShortcutMap } from "./shortcuts";
import type { View } from "./Sidebar";

const ORDER: View[] = ["batch", "history", "profiles", "docs"];

/** Ctrl+1 a Ctrl+4: saltan entre las secciones en el mismo orden que la barra lateral. */
export function shortcutsFor(navigate: (view: View) => void): ShortcutMap {
  return Object.fromEntries(ORDER.map((view, i) => [`ctrl+${i + 1}`, () => navigate(view)]));
}
