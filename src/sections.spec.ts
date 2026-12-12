import { describe, expect, it } from "vitest";
import { GROUPS, MAX_SHORTCUTS, SECTIONS, shortcutOf, type View } from "./sections";

describe("SECTIONS", () => {
  it("tiene secciones y no más de las que caben en los atajos Ctrl+1…Ctrl+9", () => {
    expect(SECTIONS.length).toBeGreaterThan(0);
    expect(SECTIONS.length).toBeLessThanOrEqual(MAX_SHORTCUTS);
  });

  it("no repite secciones y cada una tiene nombre e icono", () => {
    expect(new Set(SECTIONS.map((s) => s.id)).size).toBe(SECTIONS.length);
    for (const s of SECTIONS) {
      expect(s.label.length).toBeGreaterThan(0);
      expect(s.icon).toBeTruthy();
    }
  });

  it("cada sección pertenece a un grupo que existe", () => {
    const grupos = GROUPS.map((g) => g.id);
    for (const s of SECTIONS) expect(grupos).toContain(s.group);
  });

  it("las secciones de un grupo van seguidas y en el orden de los grupos (el orden visual es el de los atajos)", () => {
    const visual = GROUPS.flatMap((g) => SECTIONS.filter((s) => s.group === g.id).map((s) => s.id));
    expect(visual).toEqual(SECTIONS.map((s) => s.id));
  });
});

describe("shortcutOf", () => {
  it("numera los atajos según la posición de la sección", () => {
    expect(SECTIONS.map((s) => shortcutOf(s.id))).toEqual(["Ctrl 1", "Ctrl 2", "Ctrl 3", "Ctrl 4"]);
    expect(shortcutOf("history")).toBe("Ctrl 2");
  });

  it("falla con una sección que no existe en vez de mostrar un atajo inventado", () => {
    expect(() => shortcutOf("inexistente" as View)).toThrow(/no tiene atajo/);
  });
});
