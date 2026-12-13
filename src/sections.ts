import { BookOpen, FolderInput, History, Tags, type LucideIcon } from "lucide-react";

export type SectionGroup = "work" | "support";

export interface Section {
  id: string;
  /** Nombre corto, el de la barra lateral. */
  label: string;
  /** Nombre completo, el de la paleta de comandos. */
  title: string;
  icon: LucideIcon;
  group: SectionGroup;
}

/**
 * Las secciones de la aplicación, en el orden en que se muestran. Es la única fuente de ese orden: la barra lateral,
 * los atajos Ctrl+1…Ctrl+9 y la paleta de comandos salen de aquí, y `View` se deriva de esta lista, así que una vista
 * sin sección no compila. Las secciones de un mismo grupo van seguidas.
 */
export const SECTIONS = [
  { id: "batch", label: "Nuevo lote", title: "Nuevo lote", icon: FolderInput, group: "work" },
  { id: "history", label: "Historial", title: "Historial", icon: History, group: "work" },
  { id: "profiles", label: "Perfiles", title: "Perfiles de etiquetado", icon: Tags, group: "work" },
  { id: "docs", label: "Ayuda", title: "Ayuda y documentación", icon: BookOpen, group: "support" },
] as const satisfies readonly Section[];

export type AppSection = (typeof SECTIONS)[number];
export type View = AppSection["id"];

export const GROUPS: readonly { id: SectionGroup; label: string }[] = [
  { id: "work", label: "Trabajo" },
  { id: "support", label: "Soporte" },
];

/** Hay teclas del 1 al 9: más secciones que eso no tendrían atajo. */
export const MAX_SHORTCUTS = 9;

/** El atajo de una sección, tal como se muestra («Ctrl 2»). */
export function shortcutOf(view: View): string {
  const index = SECTIONS.findIndex((s) => s.id === view);
  if (index < 0 || index >= MAX_SHORTCUTS) throw new Error(`La sección «${view}» no tiene atajo Ctrl+N`);
  return `Ctrl ${index + 1}`;
}
