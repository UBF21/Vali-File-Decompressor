/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "./appVersion";

const leer = (ruta: string) => readFileSync(join(__dirname, "..", ruta), "utf8");

describe("APP_VERSION", () => {
  it("tiene forma de versión semántica", () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+(-[\w.]+)?$/);
  });

  it("coincide con la de tauri.conf.json y la de Cargo.toml (las tres se suben a la vez)", () => {
    expect(JSON.parse(leer("src-tauri/tauri.conf.json")).version).toBe(APP_VERSION);
    // Solo la sección [package]: una `version = ...` de otra sección (p. ej. una dependencia) no cuenta.
    const paquete = leer("src-tauri/Cargo.toml").match(/^\[package\]\r?\n((?:(?!\[).*\r?\n)+)/m)?.[1] ?? "";
    expect(paquete.match(/^version\s*=\s*"([^"]+)"/m)?.[1]).toBe(APP_VERSION);
  });
});
