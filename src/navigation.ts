import type { ShortcutMap } from "./shortcuts";
import { SECTIONS, type View } from "./sections";

const ORDER: View[] = SECTIONS.map((s) => s.id);

/** Ctrl+1 a Ctrl+N: saltan entre las secciones en el mismo orden que la barra lateral (el de `SECTIONS`). */
export function shortcutsFor(navigate: (view: View) => void): ShortcutMap {
  return Object.fromEntries(ORDER.map((view, i) => [`ctrl+${i + 1}`, () => navigate(view)]));
}
