// Arnés compartido del e2e de interfaz: lanza la app real (Tauri + WebView2), siembra datos y ofrece utilidades.
// Requiere `pnpm dev` (Vite) y el binario de depuración compilado (`cargo build` en src-tauri).
// Los datos reales de la app se respaldan antes de cada archivo de pruebas y se restauran al terminar.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach } from "node:test";
import { chromium } from "playwright-core";

export const ROOT = path.resolve(import.meta.dirname, "..");
const DEV_URL = process.env.E2E_DEV_URL ?? "http://localhost:1420";
const CDP_PORT = Number(process.env.E2E_CDP_PORT ?? 9333);
// E2E_EXE apunta a un binario ya construido (p. ej. el instalado): usa su interfaz embebida en vez de Vite.
const CUSTOM_EXE = process.env.E2E_EXE;
const EXE = CUSTOM_EXE ?? path.join(ROOT, "src-tauri", "target", "debug", "Vali-File-Decompressor.exe");
const APP_URL = CUSTOM_EXE ? "http://tauri.localhost" : DEV_URL;
const FIXTURES_EXE = path.join(ROOT, "src-tauri", "target", "debug", "examples", "make_fixtures.exe");

export const APPDATA = path.join(process.env.APPDATA ?? "", "vali.file.decompressor");
export const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "zip-e2e-"));
export const DEST = path.join(WORK, "destino");
const FIX = path.join(WORK, "fixtures");
const BACKUP = path.join(WORK, "appdata-backup");

export const PROFILE = {
  id: "p1",
  name: "Cliente y mes",
  fallbackFolder: "Sin clasificar",
  rules: [
    { id: "r1", name: "Por cliente y mes", pattern: String.raw`^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})`, folder: "{cliente}/{anio}-{mes}" },
    { id: "r2", name: "Facturas", pattern: "factura", folder: "Facturas" },
  ],
};
const BASE_SETTINGS = { destination: DEST, batchFolder: true, batchName: "E2E", layout: "perZip", conflict: "rename", moveOriginals: false, profileId: "p1", onboarded: true };

/** Ventana de la app; es un enlace vivo: se asigna al lanzar. */
export let page;
let app;
let browser;
let seq = 0;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const exists = (...p) => fs.existsSync(path.join(...p));
export const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
export const countFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length : 0);

export async function waitFor(fn, what, ms = 20000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      last = e;
    }
    await sleep(150);
  }
  throw new Error(`Tiempo agotado esperando: ${what}${last ? ` (${last.message})` : ""}`);
}

/** Copia fixtures a una carpeta propia del test, para que ninguno dependa de lo que hizo otro. */
export function stage(...names) {
  const dir = path.join(WORK, `entrada-${++seq}`);
  fs.mkdirSync(dir, { recursive: true });
  return names.map((n) => {
    const target = path.join(dir, n);
    fs.copyFileSync(path.join(FIX, n), target);
    return target;
  });
}

export const fixturesDir = () => FIX;

export function writeStore(name, value) {
  fs.mkdirSync(APPDATA, { recursive: true });
  fs.writeFileSync(path.join(APPDATA, `${name}.json`), JSON.stringify(value));
}

function killApp() {
  if (!app?.pid) return;
  try {
    execFileSync("taskkill", ["/PID", String(app.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* ya había cerrado */
  }
}

const reachable = (url) => fetch(url, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);

async function launch() {
  if (!CUSTOM_EXE) assert.ok(await reachable(DEV_URL),`Vite no está corriendo en ${DEV_URL} (ejecuta \`pnpm dev\`)`);
  assert.ok(fs.existsSync(EXE), `Falta el binario: ${EXE} (ejecuta cargo build en src-tauri)`);
  app = spawn(EXE, [], {
    stdio: "ignore",
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP_PORT}`,
      WEBVIEW2_USER_DATA_FOLDER: path.join(WORK, "webview"),
    },
  });
  const cdp = `http://127.0.0.1:${CDP_PORT}`;
  await waitFor(() => reachable(`${cdp}/json/version`), "puerto de depuración de WebView2", 40000);
  browser = await chromium.connectOverCDP(cdp);
  page = await waitFor(() => browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith(APP_URL)), "la ventana de la app");
  page.setDefaultTimeout(15000);
  // La app guarda sus ajustes iniciales al arrancar; con el binario de producción (más rápido) esa escritura
  // podía llegar después de la siembra de la primera prueba y pisarla. Se espera a que se asiente.
  await sleep(1500);
}

/** Registra el ciclo de vida de la app para el archivo de pruebas que lo llama. */
export function useApp() {
  before(async () => {
    fs.mkdirSync(FIX, { recursive: true });
    execFileSync(FIXTURES_EXE, [FIX]);
    if (fs.existsSync(APPDATA)) fs.renameSync(APPDATA, BACKUP);
    await launch();
  });

  after(async () => {
    await browser?.close().catch(() => {});
    killApp();
    await sleep(1500);
    // Primero se devuelven los datos reales de la app; borrar el temporal es solo limpieza.
    fs.rmSync(APPDATA, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    if (fs.existsSync(BACKUP)) fs.renameSync(BACKUP, APPDATA);
    try {
      fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    } catch (e) {
      console.warn(`No se pudo borrar ${WORK}: ${e.code ?? e.message}`);
    }
  });

  beforeEach((t) => {
    t.after(async () => {
      if (t.passed !== false) return;
      const dir = path.join(ROOT, "e2e", "artifacts");
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `${t.name.replace(/\W+/g, "_").slice(0, 60)}.png`) }).catch(() => {});
    });
  });
}

/** Restablece datos y recarga: cada prueba arranca de un estado conocido. */
export async function resetApp(settings = {}) {
  fs.rmSync(DEST, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  writeStore("settings", { ...BASE_SETTINGS, ...settings });
  writeStore("profiles", [PROFILE]);
  writeStore("history", []);
  await page.reload();
  await page.getByText("Arrastra tus ZIP aquí").waitFor();
}

/** Emite el evento nativo de soltar archivos sobre la ventana. */
export async function drop(paths) {
  // La app registra su escucha de «soltar» de forma asíncrona (al montar y al cambiar de fase): se le da margen.
  await sleep(350);
  await page.evaluate(
    (p) => window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "tauri://drag-drop", payload: { paths: p, position: { x: 20, y: 20 } } }),
    paths,
  );
}

export const extractButton = () => page.getByRole("button", { name: /^Extraer/ });
export const passwordOf = (zip) => page.getByRole("textbox", { name: `Contraseña de ${zip}` });
export const settingsToggle = () => page.getByRole("button", { name: "Mostrar u ocultar los ajustes" });
export const row = (name) => page.getByText(name, { exact: true });

const VIEW_MARKER = { batch: "Elige los zips, revisa", history: "Cada lote queda registrado", profiles: "Reglas que clasifican", docs: "Cómo funciona cada parte" };

/** Navega con el menú lateral (funciona plegado) y espera a que la vista real reemplace al esqueleto. */
export async function goto(view) {
  await page.locator("[data-sidebar=menu-button]").nth({ batch: 0, history: 1, profiles: 2, docs: 3 }[view]).click();
  await page.getByText(VIEW_MARKER[view]).first().waitFor();
}

export async function startExtraction() {
  await extractButton().click();
  await page.getByRole("button", { name: "Nuevo lote" }).waitFor({ timeout: 60000 });
}
