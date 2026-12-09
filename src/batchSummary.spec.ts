import { describe, expect, it } from "vitest";
import { summarizeBatch } from "./batchSummary";
import type { PreviewRow, Progress } from "./types";

const row = (name: string, extra: Partial<PreviewRow> = {}): PreviewRow => ({
  path: name,
  fileName: name,
  sizeBytes: 1,
  entries: 1,
  uncompressedBytes: 1,
  format: "ZIP", encrypted: false,
  label: "",
  rule: null,
  outDir: "",
  error: null,
  ...extra,
});

const prog = (path: string, status: Progress["status"], done = 0, total = 0): Progress => ({
  index: 0,
  path,
  status,
  doneFiles: done,
  totalFiles: total,
  message: null,
  outDir: null,
});

describe("summarizeBatch", () => {
  it("separa válidos, cifrados y cifrados sin contraseña", () => {
    const rows = [row("a"), row("b", { encrypted: true }), row("c", { encrypted: true }), row("d", { error: "roto" })];
    const s = summarizeBatch(rows, {}, [], { b: "clave" });
    expect(s.valid.map((r) => r.path)).toEqual(["a", "b", "c"]);
    expect(s.encrypted).toHaveLength(2);
    expect(s.missingPassword.map((r) => r.path)).toEqual(["c"]);
  });

  it("calcula el avance mezclando terminados y en curso", () => {
    const targets = ["a", "b", "c", "d"];
    const progress = { a: prog("a", "done"), b: prog("b", "running", 1, 2), c: prog("c", "error") };
    const s = summarizeBatch([], progress, targets, {});
    expect(s.completed).toBe(2);
    expect(s.overall).toBeCloseTo((1 + 0.5 + 1 + 0) / 4);
  });

  it("no divide por cero sin objetivos ni archivos", () => {
    expect(summarizeBatch([], {}, [], {}).overall).toBe(0);
    expect(summarizeBatch([], { a: prog("a", "running", 0, 0) }, ["a"], {}).overall).toBe(0);
  });

  it("marca pendientes los que necesitan contraseña", () => {
    const rows = [row("a"), row("b"), row("c")];
    const progress = { a: prog("a", "needs-password"), b: prog("b", "wrong-password"), c: prog("c", "done") };
    expect(summarizeBatch(rows, progress, [], {}).pending.map((r) => r.path)).toEqual(["a", "b"]);
  });
});
