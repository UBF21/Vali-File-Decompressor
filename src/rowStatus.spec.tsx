import { describe, expect, it } from "vitest";
import { destinationSegments, statusOf } from "./rowStatus";
import type { PreviewRow, Progress } from "./types";

const base: PreviewRow = {
  path: "C:\\z\\ACME_20261207.zip",
  fileName: "ACME_20261207.zip",
  sizeBytes: 10,
  entries: 3,
  uncompressedBytes: 30,
  format: "ZIP", encrypted: false,
  label: "ACME\\2026-12",
  rule: "Por cliente",
  outDir: "",
  error: null,
};

const progress = (status: Progress["status"], extra: Partial<Progress> = {}): Progress => ({
  index: 0,
  path: base.path,
  status,
  doneFiles: 3,
  totalFiles: 3,
  message: null,
  outDir: null,
  ...extra,
});

describe("destinationSegments", () => {
  it("separa la etiqueta (con / o \\) y añade el nombre del zip sin extensión", () => {
    expect(destinationSegments(base, true)).toEqual(["ACME", "2026-12", "ACME_20261207"]);
  });

  it("quita la extensión de los .7z y .rar igual que la de los .zip, sin importar mayúsculas", () => {
    for (const name of ["ACME_20261207.7z", "ACME_20261207.RAR", "ACME_20261207.Zip"]) {
      expect(destinationSegments({ ...base, fileName: name }, true)).toEqual(["ACME", "2026-12", "ACME_20261207"]);
    }
  });

  it("no añade carpeta por zip en modo 'todo junto'", () => {
    expect(destinationSegments(base, false)).toEqual(["ACME", "2026-12"]);
  });

  it("devuelve vacío sin etiqueta ni carpeta por zip", () => {
    expect(destinationSegments({ ...base, label: "" }, false)).toEqual([]);
  });
});

describe("statusOf", () => {
  it("muestra el error del archivo por encima de todo", () => {
    expect(statusOf({ ...base, error: "dañado" }, progress("done"))).toMatchObject({ tone: "bad", text: "dañado" });
  });

  it("pide contraseña a un zip cifrado sin resultado todavía", () => {
    expect(statusOf({ ...base, encrypted: true }, undefined)).toMatchObject({ tone: "warn" });
  });

  it("informa los archivos extraídos al terminar", () => {
    expect(statusOf(base, progress("done"))).toMatchObject({ tone: "ok", text: "3 archivos extraídos" });
  });

  it("distingue contraseña incorrecta de contraseña requerida", () => {
    expect(statusOf(base, progress("wrong-password")).tone).toBe("bad");
    expect(statusOf(base, progress("needs-password")).tone).toBe("warn");
  });

  it("está listo para extraer cuando no hay nada pendiente", () => {
    expect(statusOf(base, undefined)).toMatchObject({ tone: "neutral", text: "Listo para extraer" });
  });
});
