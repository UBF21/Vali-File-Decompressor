import { describe, expect, it } from "vitest";
import { estimateRemaining, formatBytes, formatDuration, plural, toCsv, uid } from "./format";

describe("formatBytes", () => {
  it("usa bytes por debajo de 1 KB", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
  });

  it("escala a KB, MB y GB con un decimal por debajo de 10", () => {
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatBytes(250 * 1024 * 1024)).toBe("250 MB");
    expect(formatBytes(3 * 1024 ** 3)).toBe("3.0 GB");
  });

  it("no pasa de TB", () => {
    expect(formatBytes(5000 * 1024 ** 4)).toMatch(/TB$/);
  });
});

describe("toCsv", () => {
  it("separa con punto y coma y cierra filas con CRLF", () => {
    expect(toCsv([["a", "b"], ["c", "d"]])).toBe('"a";"b"\r\n"c";"d"');
  });

  it("escapa comillas dobles duplicándolas", () => {
    expect(toCsv([['di "hola"']])).toBe('"di ""hola"""');
  });

  it("conserva separadores y saltos de línea dentro de una celda", () => {
    expect(toCsv([["a;b\nc"]])).toBe('"a;b\nc"');
  });

  it.each(["=SUMA(A1)", "+1+1", "-2+3", "@cmd", "\t=1", "\r=1"])("neutraliza la fórmula %j", (cell) => {
    expect(toCsv([[cell]])).toBe(`"'${cell}"`);
  });

  it("no toca los textos normales ni los números", () => {
    expect(toCsv([["ACME_2026.zip", "12", "a=b"]])).toBe('"ACME_2026.zip";"12";"a=b"');
  });
});

describe("plural", () => {
  it("usa singular solo para 1", () => {
    expect(plural(1, "zip", "zips")).toBe("1 zip");
    expect(plural(0, "zip", "zips")).toBe("0 zips");
    expect(plural(2, "zip", "zips")).toBe("2 zips");
  });
});

describe("uid", () => {
  it("genera ids distintos", () => {
    expect(uid()).not.toBe(uid());
  });
});

describe("formatDuration", () => {
  it("usa segundos, minutos y horas", () => {
    expect(formatDuration(45_000)).toBe("45 s");
    expect(formatDuration(200_000)).toBe("3 min 20 s");
    expect(formatDuration(3_900_000)).toBe("1 h 05 min");
    expect(formatDuration(-5)).toBe("0 s");
  });
});

describe("estimateRemaining", () => {
  it("espera a tener datos suficientes", () => {
    expect(estimateRemaining(500, 0.5)).toBeNull();
    expect(estimateRemaining(10_000, 0.01)).toBeNull();
  });
  it("proyecta el tiempo que falta", () => {
    expect(estimateRemaining(10_000, 0.5)).toBe(10_000);
    expect(estimateRemaining(30_000, 0.75)).toBe(10_000);
  });
});
