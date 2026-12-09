import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { DEST, drop, extractButton, fixturesDir, page, passwordOf, resetApp, row, stage, useApp, waitFor } from "./harness.mjs";

useApp();

describe("arranque y vista inicial", () => {
  it("arranca con el menú plegado, zona de arrastre y extraer deshabilitado", async () => {
    await resetApp();
    assert.equal(await page.locator("[data-slot=sidebar]").first().getAttribute("data-state"), "collapsed");
    await page.getByText("Arrastra tus ZIP aquí").waitFor();
    assert.ok(await extractButton().isDisabled());
    await page.getByText("Agrega archivos para empezar.").waitFor();
  });

  it("el menú se despliega y se pliega con el botón del encabezado", async () => {
    await resetApp();
    const sidebar = page.locator("[data-slot=sidebar]").first();
    await page.getByRole("button", { name: "Plegar o expandir el menú" }).click();
    await waitFor(async () => (await sidebar.getAttribute("data-state")) === "expanded", "menú expandido");
    await page.getByText("Lotes de archivos").waitFor();
    await page.getByRole("button", { name: "Plegar o expandir el menú" }).click();
    await waitFor(async () => (await sidebar.getAttribute("data-state")) === "collapsed", "menú plegado");
  });

  it("muestra el destino sembrado y el perfil elegido", async () => {
    await resetApp();
    await page.getByText(path.basename(DEST), { exact: false }).first().waitFor();
    await page.getByRole("combobox", { name: "Perfil de etiquetado" }).filter({ hasText: "Cliente y mes" }).waitFor();
  });
});

describe("agregar archivos", () => {
  it("varios zips por arrastre: etiquetas, cifrados y dañados", async () => {
    await resetApp();
    const zips = stage("ACME_20261207.zip", "ACME_20261105.zip", "GLOBEX_20261201.zip", "factura_diciembre.zip", "varios.zip", "roto.zip");
    await drop(zips);
    await page.getByText("ACME_20261207.zip").waitFor();
    for (const name of ["ACME_20261105.zip", "GLOBEX_20261201.zip", "factura_diciembre.zip", "varios.zip", "roto.zip"]) {
      await row(name).waitFor();
    }
    await page.getByText("2026-12").first().waitFor();
    await page.getByText("2026-11").first().waitFor();
    await page.getByText("Sin clasificar").first().waitFor();
    await page.getByText("Regla: Facturas").waitFor();
    await passwordOf("GLOBEX_20261201.zip").waitFor();
    await page.getByText("1 zip cifrado sin contraseña").waitFor();
    await page.getByText(/dañado/i).first().waitFor();
    await extractButton().filter({ hasText: "5 zips" }).waitFor();
  });

  it("soltar una carpeta busca los zips dentro, sin repetir", async () => {
    await resetApp();
    await drop([fixturesDir(), path.join(fixturesDir(), "varios.zip")]);
    for (const name of ["ACME_20261207.zip", "GLOBEX_20261201.zip", "varios.zip", "roto.zip", "PESADO_20261201.zip"]) {
      await row(name).waitFor();
    }
    assert.equal(await row("varios.zip").count(), 1);
  });

  it("quitar un archivo y vaciar la lista", async () => {
    await resetApp();
    const [a, b] = stage("ACME_20261207.zip", "varios.zip");
    await drop([a, b]);
    await row("varios.zip").waitFor();
    await page.getByRole("button", { name: "Quitar varios.zip del lote" }).click();
    await waitFor(async () => (await row("varios.zip").count()) === 0, "fila quitada");
    await page.getByRole("button", { name: "Vaciar" }).click();
    await page.getByText("Arrastra tus ZIP aquí").waitFor();
  });

  it("la pestaña Estructura muestra el árbol de carpetas que se creará", async () => {
    await resetApp();
    await drop(stage("ACME_20261207.zip", "GLOBEX_20261201.zip", "varios.zip"));
    await row("varios.zip").waitFor();
    await page.getByRole("tab", { name: "Estructura" }).click();
    await page.getByText("12 archivos").first().waitFor();
    await page.getByText("Sin clasificar").first().waitFor();
    await page.getByRole("tab", { name: "Archivos" }).click();
  });
});

