import { describe, expect, it } from "vitest";
import type { Finished, PreviewRow } from "./types";
import { buildEntry } from "./useAppData";

const row = (path: string, label: string): PreviewRow => ({
  path,
  fileName: path.split("\\").pop() ?? path,
  sizeBytes: 10,
  entries: 1,
  uncompressedBytes: 10,
  format: "ZIP", encrypted: false,
  label,
  rule: null,
  outDir: "",
  error: null,
});

const finished: Finished = {
  batchRoot: "C:\\Destino\\Lote",
  cancelled: false,
  results: [
    { path: "C:\\z\\a.zip", status: "done", files: 3, skipped: 0, message: null, outDir: "x" },
    { path: "C:\\z\\perdido.zip", status: "error", files: 0, skipped: 0, message: "roto", outDir: null },
  ],
};

describe("buildEntry", () => {
  it("enriquece cada resultado con nombre de archivo y etiqueta normalizada", () => {
    const entry = buildEntry(finished, [row("C:\\z\\a.zip", "ACME\\2026-12")]);
    expect(entry.results[0]).toMatchObject({ fileName: "a.zip", label: "ACME/2026-12" });
  });

  it("deduce el nombre desde la ruta si el archivo ya no está en la lista", () => {
    const entry = buildEntry(finished, []);
    expect(entry.results[1]).toMatchObject({ fileName: "perdido.zip", label: "" });
  });

  it("registra como error los archivos dañados que la vista previa descartó", () => {
    const damaged = { ...row("C:\\z\\roto.rar", ""), error: "RAR dañado" };
    const entry = buildEntry(finished, [row("C:\\z\\a.zip", "ACME"), damaged]);
    expect(entry.results).toHaveLength(3);
    expect(entry.results[2]).toMatchObject({ fileName: "roto.rar", status: "error", message: "RAR dañado", files: 0 });
  });

  it("no duplica un archivo con error que sí llegó al motor", () => {
    const failed = { ...row("C:\\z\\perdido.zip", ""), error: "roto" };
    expect(buildEntry(finished, [failed]).results).toHaveLength(2);
  });

  it("conserva la carpeta del lote y el estado de cancelación", () => {
    const entry = buildEntry({ ...finished, cancelled: true }, []);
    expect(entry.batchRoot).toBe("C:\\Destino\\Lote");
    expect(entry.cancelled).toBe(true);
    expect(entry.id).toBeTruthy();
  });
});
