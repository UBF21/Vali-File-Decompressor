import { destinationSegments } from "./rowStatus";
import type { PreviewRow } from "./types";

export interface TreeNode {
  name: string;
  children: TreeNode[];
  /** Archivos que contendrá esta carpeta, contando las subcarpetas. */
  files: number;
  /** Zips que terminan en esta carpeta (hojas). */
  zips: number;
}

const node = (name: string): TreeNode => ({ name, children: [], files: 0, zips: 0 });

/** Nombre por defecto de la carpeta de lote, igual que el del backend: Lote_AAAA-MM-DD. */
export function defaultBatchName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `Lote_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Árbol de carpetas que resultará de extraer las filas válidas con la configuración actual. */
export function buildTree(rootName: string, rows: PreviewRow[], perZip: boolean): TreeNode {
  const root = node(rootName);
  for (const row of rows) {
    if (row.error) continue;
    let current = root;
    current.files += row.entries;
    for (const segment of destinationSegments(row, perZip)) {
      let child = current.children.find((c) => c.name === segment);
      if (!child) {
        child = node(segment);
        current.children.push(child);
      }
      child.files += row.entries;
      current = child;
    }
    current.zips += 1;
  }
  sortTree(root);
  return root;
}

function sortTree(n: TreeNode) {
  n.children.sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }));
  n.children.forEach(sortTree);
}

export const countFolders = (n: TreeNode): number =>
  n.children.reduce((sum, c) => sum + 1 + countFolders(c), 0);
