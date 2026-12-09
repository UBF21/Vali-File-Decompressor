import { describe, expect, it } from "vitest";
import type { PreviewRow } from "./types";
import { buildTree, countFolders, defaultBatchName } from "./tree";

const row = (fileName: string, label: string, entries: number, error: string | null = null): PreviewRow => ({
  path: `C:\\z\\${fileName}`,
  fileName,
  sizeBytes: 1,
  entries,
  uncompressedBytes: 1,
  format: "ZIP", encrypted: false,
  label,
  rule: null,
  outDir: "",
  error,
});

describe("buildTree", () => {
  it("agrupa por etiqueta y agrega una carpeta por zip", () => {
    const tree = buildTree("Lote", [row("ACME_1.zip", "ACME/2026-12", 5), row("ACME_2.zip", "ACME/2026-12", 3)], true);
    const acme = tree.children[0];
    expect(acme.name).toBe("ACME");
    expect(acme.children[0].name).toBe("2026-12");
    expect(acme.children[0].children.map((c) => c.name)).toEqual(["ACME_1", "ACME_2"]);
    expect(tree.files).toBe(8);
  });

  it("en modo 'todo junto' no crea carpeta por zip y cuenta los zips de la hoja", () => {
    const tree = buildTree("Lote", [row("a.zip", "Facturas", 2), row("b.zip", "Facturas", 4)], false);
    expect(tree.children).toHaveLength(1);
    expect(tree.children[0]).toMatchObject({ name: "Facturas", files: 6, zips: 2, children: [] });
  });

  it("ignora los zips con error", () => {
    const tree = buildTree("Lote", [row("roto.zip", "X", 9, "dañado"), row("ok.zip", "Y", 1)], true);
    expect(tree.children.map((c) => c.name)).toEqual(["Y"]);
    expect(tree.files).toBe(1);
  });

  it("ordena carpetas de forma natural", () => {
    const tree = buildTree("Lote", [row("a.zip", "Cli10", 1), row("b.zip", "Cli2", 1)], false);
    expect(tree.children.map((c) => c.name)).toEqual(["Cli2", "Cli10"]);
  });

  it("cuenta las carpetas descendientes", () => {
    const tree = buildTree("Lote", [row("a.zip", "A/B", 1)], true);
    expect(countFolders(tree)).toBe(3);
  });
});

describe("defaultBatchName", () => {
  it("usa el formato Lote_AAAA-MM-DD con ceros a la izquierda", () => {
    expect(defaultBatchName(new Date(2026, 0, 5))).toBe("Lote_2026-01-05");
  });
});
