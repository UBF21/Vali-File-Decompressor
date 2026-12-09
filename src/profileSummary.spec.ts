import { describe, expect, it } from "vitest";
import { profileInsights, totalRules } from "./profileSummary";
import type { Profile } from "./types";

const profile = (rules: Array<[string, string]>): Profile => ({
  id: "p",
  name: "P",
  fallbackFolder: "Sin clasificar",
  rules: rules.map(([pattern, folder], i) => ({ id: `r${i}`, name: `r${i}`, pattern, folder })),
});

describe("profileInsights", () => {
  it("perfil vacío", () => {
    expect(profileInsights(profile([]))).toEqual({ rules: 0, dynamic: 0, captures: 0 });
  });

  it("cuenta reglas dinámicas y datos capturados sin repetir", () => {
    const p = profile([
      [String.raw`^(?P<cliente>[^_]+)_(?P<anio>\d{4})`, "{cliente}/{anio}"],
      [String.raw`^(?P<cliente>\w+)_fact`, "Facturas"],
      ["factura", "Facturas"],
    ]);
    expect(profileInsights(p)).toEqual({ rules: 3, dynamic: 1, captures: 2 });
  });

  it("una carpeta con «/» cuenta como dinámica", () => {
    expect(profileInsights(profile([["x", "A/B"]])).dynamic).toBe(1);
  });
});

describe("totalRules", () => {
  it("suma las reglas de todos los perfiles", () => {
    expect(totalRules([profile([["a", "A"]]), profile([["b", "B"], ["c", "C"]])])).toBe(3);
    expect(totalRules([])).toBe(0);
  });
});
