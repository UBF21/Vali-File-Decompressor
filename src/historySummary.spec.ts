import { describe, expect, it } from "vitest";
import { pathParts, relativeDay, summarizeEntry } from "./historySummary";
import type { HistoryEntry } from "./types";

const item = (status: HistoryEntry["results"][number]["status"], files = 0) => ({
  path: "a.zip", fileName: "a.zip", label: "", status, files, skipped: 0, message: null, outDir: null,
});
const entry = (results: HistoryEntry["results"], cancelled = false): HistoryEntry => ({
  id: "1", date: "2026-12-07T09:00:00", batchRoot: "C:/x", cancelled, results,
});

describe("summarizeEntry", () => {
  it("todo extraído es ok", () => {
    const s = summarizeEntry(entry([item("done", 3), item("done", 4)]));
    expect(s).toMatchObject({ total: 2, ok: 2, files: 7, issues: 0, tone: "ok" });
  });
  it("un error marca el lote como malo", () => {
    expect(summarizeEntry(entry([item("done"), item("error")])).tone).toBe("bad");
  });
  it("una contraseña pendiente es aviso", () => {
    expect(summarizeEntry(entry([item("done"), item("needs-password")])).tone).toBe("warn");
  });
  it("cancelado es neutro", () => {
    expect(summarizeEntry(entry([item("done"), item("cancelled")], true)).tone).toBe("neutral");
  });
});

describe("relativeDay", () => {
  const now = new Date(2026, 11, 7, 15);
  it("nombra hoy y ayer", () => {
    expect(relativeDay(new Date(2026, 11, 7, 9).toISOString(), now)).toBe("Hoy");
    expect(relativeDay(new Date(2026, 11, 6, 9).toISOString(), now)).toBe("Ayer");
    expect(relativeDay(new Date(2026, 11, 4, 9).toISOString(), now)).toBe("Hace 3 días");
  });
});

describe("pathParts", () => {
  it("separa rutas de Windows y Unix", () => {
    expect(pathParts("C:\\Docs\\Lote")).toEqual(["C:", "Docs", "Lote"]);
    expect(pathParts("/home/u/x")).toEqual(["home", "u", "x"]);
  });
});
