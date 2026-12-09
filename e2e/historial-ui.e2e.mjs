import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APPDATA, drop, goto, page, read, resetApp, row, stage, startExtraction, useApp, waitFor } from "./harness.mjs";

useApp();

describe("historial", () => {
  it("vacío al inicio, con lotes después y se puede borrar", async () => {
    await resetApp();
    await goto("history");
    await page.getByText("Todavía no hay lotes").waitFor();

    await goto("batch");
    await drop(stage("varios.zip", "roto.zip"));
    await row("roto.zip").waitFor();
    await startExtraction();
    await goto("history");
    await page.getByText("1 de 2 zips ·").first().waitFor();
    await page.getByText("Abrir carpeta").waitFor();
    await page.getByText("Exportar CSV").waitFor();
    await row("Extraído").first().waitFor();

    await page.getByRole("button", { name: "Borrar historial" }).click();
    await page.getByRole("button", { name: "Borrar", exact: true }).click();
    await page.getByText("Todavía no hay lotes").waitFor();
    assert.equal(JSON.parse(read(APPDATA, "history.json")).length, 0);
  });

  it("varios lotes se listan del más reciente al más antiguo", async () => {
    await resetApp();
    for (const zip of ["varios.zip", "ACME_20261207.zip"]) {
      await drop(stage(zip));
      await row(zip).waitFor();
      await startExtraction();
      await page.getByRole("button", { name: "Nuevo lote" }).click();
    }
    await goto("history");
    await page.getByText("2 lotes").waitFor();
    const history = JSON.parse(read(APPDATA, "history.json"));
    assert.equal(history.length, 2);
    assert.ok(history[0].results[0].fileName.startsWith("ACME"), "el más reciente va primero");
  });
});

describe("interfaz", () => {
  it("al navegar entre secciones aparece un esqueleto de carga", async () => {
    await resetApp();
    const seen = await page.evaluate(async () => {
      const buttons = [...document.querySelectorAll("[data-sidebar=menu-button]")];
      const out = [];
      for (const i of [1, 2, 0]) {
        buttons[i].click();
        await new Promise((r) => setTimeout(r, 80));
        out.push(document.querySelectorAll("[role=status][aria-busy=true] [data-slot=skeleton]").length);
        await new Promise((r) => setTimeout(r, 600));
      }
      return out;
    });
    assert.ok(seen.every((n) => n > 10), `esqueletos por sección: ${seen}`);
    await page.getByText("Arrastra tus ZIP aquí").waitFor();
  });

  it("cambia entre tema oscuro y claro", async () => {
    await resetApp();
    const html = page.locator("html");
    await page.locator("[data-sidebar=footer] button").first().click();
    await page.getByRole("menuitemradio", { name: "Oscuro" }).click();
    await waitFor(async () => (await html.getAttribute("class"))?.includes("dark"), "tema oscuro");
    await page.getByRole("menuitemradio").first().waitFor({ state: "detached" });
    await page.locator("[data-sidebar=footer] button").first().click();
    await page.getByRole("menuitemradio", { name: "Claro" }).click();
    await waitFor(async () => !(await html.getAttribute("class"))?.includes("dark"), "tema claro");
  });

  it("la paleta de comandos abre con Ctrl+K y navega", async () => {
    await resetApp();
    await page.keyboard.press("Control+k");
    await page.getByRole("dialog").waitFor();
    await page.keyboard.type("Perfiles");
    await page.keyboard.press("Enter");
    await page.getByText("Perfiles de etiquetado").waitFor();
  });

  it("atajos Ctrl+1/2/3 cambian de sección", async () => {
    await resetApp();
    await page.keyboard.press("Control+3");
    await page.getByText("Perfiles de etiquetado").waitFor();
    await page.keyboard.press("Control+2");
    await page.getByText("Cada lote queda registrado").waitFor();
    await page.keyboard.press("Control+1");
    await page.getByText("Arrastra tus ZIP aquí").waitFor();
  });
});
