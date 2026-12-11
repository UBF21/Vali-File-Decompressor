/// <reference types="node" />
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Un archivo que la aplicación necesita pero que .gitignore deja fuera no se nota en local (existe en disco) y sí en
// el instalador del CI, que se compila desde un clon limpio. Estas pruebas lo detectan antes de subir.
const raiz = join(__dirname, "..");

/**
 * Archivos versionados en git. Fuera del CI devuelve `null` si no es un clon (p. ej. un zip del código fuente); en el
 * CI un fallo de git se propaga, porque saltarse la comprobación en silencio es justo el fallo que se quiere cazar.
 */
function versionados(): Set<string> | null {
  try {
    const salida = execFileSync("git", ["ls-files", "-z"], { cwd: raiz, encoding: "utf8" });
    return new Set(salida.split("\0").filter(Boolean));
  } catch (e) {
    if (process.env.CI) throw e;
    return null;
  }
}

function archivosDe(carpeta: string): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name);
    return e.isDirectory() ? archivosDe(ruta) : [ruta];
  });
}

/** Recursos con ruta absoluta (`"/app-icon.png"`) que el código pide a la carpeta `public/`. */
function recursosPublicos(): { desde: string; archivo: string }[] {
  const fuentes = [...archivosDe(join(raiz, "src")), join(raiz, "index.html")].filter(
    (f) => /\.(tsx?|css|html)$/.test(f) && !f.endsWith(".spec.ts"),
  );
  const patron = /["'(]\/([\w./-]+\.(?:png|svg|ico|jpe?g|webp|gif|woff2?))["')]/g;
  return fuentes.flatMap((f) =>
    [...readFileSync(f, "utf8").matchAll(patron)].map((m) => ({ desde: relative(raiz, f), archivo: `public/${m[1]}` })),
  );
}

function iconosDeTauri(): string[] {
  const conf = JSON.parse(readFileSync(join(raiz, "src-tauri", "tauri.conf.json"), "utf8"));
  return (conf.bundle?.icon ?? []).map((i: string) => `src-tauri/${i}`);
}

function comprobar(archivos: string[]) {
  const git = versionados();
  const faltan = archivos.filter((a) => !existsSync(join(raiz, a)));
  const sinVersionar = git ? archivos.filter((a) => !git.has(a)) : [];
  return { faltan, sinVersionar };
}

describe("archivos que la aplicación necesita", () => {
  it("los recursos públicos que usa la interfaz existen y están versionados", () => {
    const recursos = recursosPublicos();
    expect(recursos.length, "debería haber al menos el logo de la barra lateral").toBeGreaterThan(0);
    const { faltan, sinVersionar } = comprobar([...new Set(recursos.map((r) => r.archivo))]);
    expect(faltan, "no existen").toEqual([]);
    expect(sinVersionar, "existen pero git no los versiona (¿.gitignore?)").toEqual([]);
  });

  it("los iconos del instalador existen y están versionados", () => {
    const iconos = iconosDeTauri();
    expect(iconos.length).toBeGreaterThan(0);
    const { faltan, sinVersionar } = comprobar(iconos);
    expect(faltan, "no existen").toEqual([]);
    expect(sinVersionar, "existen pero git no los versiona (¿.gitignore?)").toEqual([]);
  });
});
