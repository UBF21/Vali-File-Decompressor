import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { APPDATA, DEST, countFiles, drop, exists, page, read, resetApp, row, settingsToggle, stage, startExtraction, useApp, waitFor } from "./harness.mjs";

useApp();

describe("ajustes de organización", () => {
  it("Todo junto: mezcla el contenido en una sola carpeta", async () => {
    await resetApp({ profileId: null, batchFolder: false });
    await page.getByRole("radio", { name: /Todo junto/ }).click();
    await drop(stage("ACME_20261207.zip", "ACME_20261105.zip"));
    await row("ACME_20261105.zip").waitFor();
    await startExtraction();
    assert.ok(exists(DEST, "acme-dic", "doc_00.txt"));
    assert.ok(exists(DEST, "acme-nov", "doc_00.txt"));
    assert.ok(!exists(DEST, "ACME_20261207"), "sin carpeta por zip");
  });

  it("política de conflictos desde el selector: conservar, omitir y reemplazar", async () => {
    await resetApp({ profileId: null, batchFolder: false });
    const [zip] = stage("varios.zip");
    const folder = path.join(DEST, "varios", "varios");
    const again = async () => {
      await page.getByRole("button", { name: "Nuevo lote" }).click();
      await drop([zip]);
      await row("varios.zip").waitFor();
      await startExtraction();
    };

    await drop([zip]);
    await row("varios.zip").waitFor();
    await startExtraction();
    assert.equal(countFiles(folder), 3);

    await again(); // conservar ambos (por defecto)
    assert.equal(countFiles(folder), 6);
    assert.ok(exists(folder, "doc_00 (1).txt"));

    await page.getByRole("button", { name: "Nuevo lote" }).click();
    await page.getByRole("combobox", { name: "Si el archivo ya existe" }).click();
    await page.getByRole("option", { name: /Omitir el nuevo/ }).click();
    await drop([zip]);
    await row("varios.zip").waitFor();
    await startExtraction();
    assert.equal(countFiles(folder), 6, "omitir no agrega nada");

    fs.writeFileSync(path.join(folder, "doc_00.txt"), "modificado");
    await page.getByRole("button", { name: "Nuevo lote" }).click();
    await page.getByRole("combobox", { name: "Si el archivo ya existe" }).click();
    await page.getByRole("option", { name: /Reemplazar/ }).click();
    await drop([zip]);
    await row("varios.zip").waitFor();
    await startExtraction();
    assert.equal(read(folder, "doc_00.txt"), "varios #0", "reemplazar restaura el contenido original");
  });

  it("mover originales a «procesados»", async () => {
    await resetApp();
    const [zip] = stage("varios.zip");
    await page.getByRole("switch", { name: "Mover los zips originales a procesados" }).click();
    await drop([zip]);
    await row("varios.zip").waitFor();
    await startExtraction();
    assert.ok(!fs.existsSync(zip), "el original ya no está en su carpeta");
    assert.ok(exists(path.dirname(zip), "procesados", "varios.zip"));
  });

  it("nombre personalizado de la carpeta del lote", async () => {
    await resetApp({ batchName: "" });
    await page.getByRole("textbox", { name: "Nombre de la carpeta del lote" }).fill("Cierre Diciembre");
    await drop(stage("varios.zip"));
    await row("varios.zip").waitFor();
    await startExtraction();
    assert.ok(exists(DEST, "Cierre Diciembre", "Sin clasificar", "varios", "varios"));
  });

  it("sin carpeta de lote, el contenido va directo al destino", async () => {
    await resetApp({ profileId: null });
    await page.getByRole("switch", { name: "Crear carpeta para este lote" }).click();
    await drop(stage("varios.zip"));
    await row("varios.zip").waitFor();
    await startExtraction();
    assert.ok(exists(DEST, "varios", "varios", "doc_00.txt"));
    assert.ok(!exists(DEST, "E2E"));
  });

  it("sin perfil: no clasifica por nombre", async () => {
    await resetApp({ profileId: null });
    await drop(stage("ACME_20261207.zip"));
    await row("ACME_20261207.zip").waitFor();
    await startExtraction();
    assert.ok(exists(DEST, "E2E", "ACME_20261207", "acme-dic", "doc_00.txt"));
    assert.ok(!exists(DEST, "E2E", "ACME"));
  });

  it("los ajustes se guardan y sobreviven a un reinicio", async () => {
    await resetApp();
    await page.getByRole("combobox", { name: "Si el archivo ya existe" }).click();
    await page.getByRole("option", { name: /Reemplazar/ }).click();
    await page.getByRole("radio", { name: /Todo junto/ }).click();
    // Los dos cambios se guardan por separado: se espera a ver ambos en disco (ninguno debe pisar al otro).
    await waitFor(() => {
      const saved = JSON.parse(read(APPDATA, "settings.json"));
      return saved.conflict === "overwrite" && saved.layout === "merged";
    }, "ajustes guardados en disco");
    await page.reload();
    await page.getByRole("combobox", { name: "Si el archivo ya existe" }).filter({ hasText: "Reemplazar" }).waitFor();
  });

  it("el panel de ajustes se oculta y se muestra", async () => {
    await resetApp();
    await page.getByText("Carpeta del lote").first().waitFor();
    await settingsToggle().click();
    await waitFor(async () => (await page.getByText("Carpeta del lote").count()) === 0, "panel oculto");
    await settingsToggle().click();
    await page.getByText("Carpeta del lote").first().waitFor();
  });

  it("al abrir el panel no aparece scroll horizontal, ni en el esqueleto ni después", async () => {
    await resetApp();
    await settingsToggle().click();
    await waitFor(async () => (await page.getByText("Carpeta del lote").count()) === 0, "panel oculto");
    await settingsToggle().click();
    const overflow = () => page.evaluate(() => [...document.querySelectorAll("[data-slot=scroll-area-viewport]")].filter((v) => v.scrollWidth > v.clientWidth).length);
    const samples = [];
    for (let i = 0; i < 12; i++) {
      samples.push(await overflow());
      await new Promise((r) => setTimeout(r, 60));
    }
    assert.deepEqual(samples.filter((n) => n > 0), [], "algún visor desbordó a lo ancho");
  });
});

