import type { Profile } from "./types";

export interface ProfileInsights {
  rules: number;
  /** Reglas cuya carpeta crea subcarpetas o usa datos del nombre. */
  dynamic: number;
  /** Datos distintos que las reglas capturan del nombre: `(?P<cliente>…)`. */
  captures: number;
}

const GROUP = /\(\?P<([A-Za-z_]\w*)>/g;

export function profileInsights(profile: Profile): ProfileInsights {
  const names = new Set<string>();
  for (const rule of profile.rules) {
    for (const m of rule.pattern.matchAll(GROUP)) names.add(m[1]);
  }
  const dynamic = profile.rules.filter((r) => r.folder.includes("/") || r.folder.includes("{")).length;
  return { rules: profile.rules.length, dynamic, captures: names.size };
}

/** Suma de reglas de todos los perfiles, para el resumen de la lista. */
export function totalRules(profiles: Profile[]): number {
  return profiles.reduce((n, p) => n + p.rules.length, 0);
}
