import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryEntry } from "./types";

const { pickSavePath, exportText } = vi.hoisted(() => ({ pickSavePath: vi.fn(), exportText: vi.fn() }));
vi.mock("./api", () => ({ pickSavePath, api: { exportText } }));

import { exportReport } from "./report";

const entry: HistoryEntry = {
  id: "1",
  date: "2026-12-07T09:12:00.000Z",
  batchRoot: "C:\\Destino\\Lote",
  cancelled: false,
  results: [
    { path: "C:\\z\\ACME_20261207.zip", fileName: "ACME_20261207.zip", label: "ACME/2026-12", status: "done", files: 12, skipped: 1, message: null, outDir: "C:\\Destino\\Lote\\ACME" },
    { path: "C:\\z\\roto.zip", fileName: "roto.zip", label: "", status: "error", files: 0, skipped: 0, message: 'No es un "zip"', outDir: null },
  ],
};

beforeEach(() => {
  pickSavePath.mockReset();
  exportText.mockReset();
  exportText.mockResolvedValue(undefined);
});

describe("exportReport", () => {
  it("sugiere un nombre con la fecha del lote", async () => {
    pickSavePath.mockResolvedValue(null);
    await exportReport(entry);
    expect(pickSavePath).toHaveBeenCalledWith("reporte-2026-12-07.csv");
  });

  it("si se cancela el diálogo no escribe nada y devuelve false", async () => {
    pickSavePath.mockResolvedValue(null);
    expect(await exportReport(entry)).toBe(false);
    expect(exportText).not.toHaveBeenCalled();
  });

  it("escribe una fila por zip con estado legible y comillas escapadas", async () => {
    pickSavePath.mockResolvedValue("C:\\Reportes\\r.csv");
    expect(await exportReport(entry)).toBe(true);
    const [path, content] = exportText.mock.calls[0] as [string, string];
    expect(path).toBe("C:\\Reportes\\r.csv");
    const lines = content.split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('"Archivo";"Estado";"Archivos extraídos";"Omitidos";"Etiqueta";"Carpeta destino";"Detalle"');
    expect(lines[1]).toBe('"ACME_20261207.zip";"Extraído";"12";"1";"ACME/2026-12";"C:\\Destino\\Lote\\ACME";""');
    expect(lines[2]).toContain('"Error"');
    expect(lines[2]).toContain('"No es un ""zip"""');
  });

  it("propaga el error de escritura para que la interfaz lo muestre", async () => {
    pickSavePath.mockResolvedValue("C:\\Reportes\\r.csv");
    exportText.mockRejectedValue("disco lleno");
    await expect(exportReport(entry)).rejects.toBe("disco lleno");
  });
});
