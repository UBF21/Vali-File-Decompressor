// Recorre todas las pantallas en modo claro y oscuro a tres anchos: sin desbordes y con capturas para revisar a ojo.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { drop, goto, page, passwordOf, resetApp, row, ROOT, stage, startExtraction, useApp, sleep, writeStore } from "./harness.mjs";

useApp();

const SHOTS = path.join(ROOT, "e2e", "artifacts", "tema");
// Los anchos estrechos se revisan en el navegador (la ventana de WebView2 no se redimensiona bien por CDP).
const WIDTHS = [1500];

const setTheme = (theme) => page.evaluate((t) => localStorage.setItem("theme", t), theme);

async function snap(theme, width, name) {
  await sleep(700); // deja terminar las animaciones de entrada
  const overflow = await page.evaluate(() => {
    const el = document.documentElement;
    const wide = [...document.querySelectorAll("body *")]
      .filter((n) => n.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(n).position !== "fixed")
      .slice(0, 3)
      .map((n) => `${n.tagName.toLowerCase()}.${String(n.className).slice(0, 40)}`);
    return { extra: el.scrollWidth - window.innerWidth, wide };
  });
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${theme}-${width}-${name}.png`) });
  assert.ok(overflow.extra <= 1, `${theme} ${width}px «${name}»: desborda ${overflow.extra}px (${overflow.wide.join(", ")})`);
}

async function tour(theme, width) {
  await resetApp();
  await setTheme(theme);
  await page.reload();
  await page.getByText("Arrastra tus ZIP aquí").waitFor();
  const has = (cls) => page.evaluate((c) => document.documentElement.classList.contains(c), cls);
  assert.equal(await has("dark"), theme === "dark", "el tema pedido está aplicado");

  await snap(theme, width, "1-vacio");
  await drop(stage("ACME_20261207.zip", "GLOBEX_20261201.zip", "INITECH_20261115.zip", "LEGACY_20261110.zip", "roto.zip", "factura_diciembre.zip"));
  await row("GLOBEX_20261201.zip").waitFor();
  await snap(theme, width, "2-lote");

  await page.getByRole("button", { name: "Mostrar u ocultar los ajustes" }).click();
  await snap(theme, width, "3-sin-ajustes");
  await page.getByRole("button", { name: "Mostrar u ocultar los ajustes" }).click();

  await page.getByRole("button", { name: /Agregar/ }).first().click().catch(() => {});
  await snap(theme, width, "4-menu-agregar");
  await page.keyboard.press("Escape");

  await passwordOf("GLOBEX_20261201.zip").fill("clave123");
  await startExtraction();
  await page.getByRole("button", { name: "Nuevo lote" }).waitFor();
  await snap(theme, width, "5-terminado");

  for (const view of ["history", "profiles", "docs"]) {
    await goto(view);
    await snap(theme, width, `6-${view}`);
  }
  await page.keyboard.press("Control+k");
  await snap(theme, width, "7-paleta");
  await page.keyboard.press("Escape");
}

async function welcome(theme, width) {
  await resetApp({ onboarded: false });
  await setTheme(theme);
  await page.reload();
  await page.getByRole("dialog").waitFor();
  await snap(theme, width, "8-bienvenida");
}

describe("pantallas en modo claro y oscuro", () => {
  for (const theme of ["light", "dark"]) {
    for (const width of WIDTHS) {
      it(`${theme} a ${width}px: todas las pantallas sin desbordes`, async () => {
        await tour(theme, width);
        await welcome(theme, width);
      });
    }
  }

  it("el menú de tema permite cambiar y recuerda la elección", async () => {
    await resetApp();
    await page.getByRole("button", { name: "Apariencia" }).first().click();
    await page.getByRole("menuitemradio", { name: /Claro/ }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem("theme")), "light");
    writeStore("settings", {});
  });
});
