import { describe, expect, it, vi } from "vitest";
import { shortcutsFor } from "./navigation";

describe("shortcutsFor", () => {
  it("asigna Ctrl+1..4 a las secciones en el orden de la barra lateral", () => {
    const navigate = vi.fn();
    const map = shortcutsFor(navigate);
    map["ctrl+1"]();
    map["ctrl+2"]();
    map["ctrl+3"]();
    map["ctrl+4"]();
    expect(navigate.mock.calls.map((c) => c[0])).toEqual(["batch", "history", "profiles", "docs"]);
  });

  it("no define atajos fuera de ese rango", () => {
    expect(Object.keys(shortcutsFor(() => undefined))).toEqual(["ctrl+1", "ctrl+2", "ctrl+3", "ctrl+4"]);
  });
});
