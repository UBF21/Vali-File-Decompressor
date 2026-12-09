import { describe, expect, it } from "vitest";
import { DOCS, searchTopics, topicById } from "./docsContent";

describe("DOCS", () => {
  it("cada tema tiene id único y contenido que mostrar", () => {
    const ids = DOCS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of DOCS) {
      expect(t.title.length).toBeGreaterThan(0);
      expect(t.lead.length).toBeGreaterThan(0);
      const has = (t.steps?.length ?? 0) + (t.points?.length ?? 0) + (t.shortcuts?.length ?? 0);
      expect(has, t.id).toBeGreaterThan(0);
    }
  });

  it("topicById encuentra un tema o devuelve undefined", () => {
    expect(topicById("etiquetas")?.title).toBe("Etiquetas y perfiles");
    expect(topicById("no-existe")).toBeUndefined();
  });
});

describe("searchTopics", () => {
  it("sin texto devuelve todos", () => {
    expect(searchTopics("  ")).toHaveLength(DOCS.length);
  });

  it("ignora mayúsculas y acentos", () => {
    const ids = searchTopics("CONTRASEÑA").map((t) => t.id);
    expect(ids).toContain("contrasenas");
    expect(searchTopics("contrasena").map((t) => t.id)).toContain("contrasenas");
  });

  it("busca también dentro del contenido", () => {
    expect(searchTopics("procesados").map((t) => t.id)).toContain("seguridad");
  });

  it("sin coincidencias devuelve lista vacía", () => {
    expect(searchTopics("zzzzqq")).toEqual([]);
  });
});
