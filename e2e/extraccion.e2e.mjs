import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { APPDATA, DEST, countFiles, drop, exists, extractButton, page, passwordOf, read, resetApp, row, stage, startExtraction, useApp, waitFor, WORK } from "./harness.mjs";

useApp();

describe("extracción", () => {
  it("lote completo con contraseña: carpetas, contenido, resumen e historial", async () => {
    await resetApp();
    const zips = stage("ACME_20261207.zip", "ACME_20261105.zip", "GLOBEX_20261201.zip", "factura_diciembre.zip", "varios.zip", "roto.zip");
    await drop(zips);
    await passwordOf("GLOBEX_20261201.zip").fill("clave123");
    await page.getByText("1 zip cifrado sin contraseña").waitFor({ state: "detached" });
    await startExtraction();
    await page.getByText("Todo extraído correctamente").waitFor();

    const root = path.join(DEST, "E2E");
    assert.equal(read(root, "ACME", "2026-12", "ACME_20261207", "acme-dic", "doc_00.txt"), "acme-dic #0");
    assert.equal(countFiles(path.join(root, "ACME", "2026-12")), 12);
    assert.equal(countFiles(path.join(root, "ACME", "2026-11")), 7);
    assert.equal(countFiles(path.join(root, "GLOBEX")), 9);
    assert.equal(countFiles(path.join(root, "Facturas")), 4);
    assert.equal(countFiles(path.join(root, "Sin clasificar")), 3);
    assert.equal(countFiles(root), 35);

    // El historial lo registra, en pantalla y en disco.
    await page.locator("[data-sidebar=menu-button]").nth(1).click();
    await page.getByText("5 de 6 zips · 35 archivos").first().waitFor();
    await page.getByText("Hoy").first().waitFor();
    const history = JSON.parse(read(APPDATA, "history.json"));
    assert.equal(history.length, 1);
    assert.equal(history[0].results.length, 6, "5 extraídos y el dañado, registrado como error");
    const roto = history[0].results.find((r) => r.fileName === "roto.zip");
    assert.equal(roto.status, "error");
    assert.ok(roto.message, "el motivo queda guardado");
  });

  it("muestra el avance en vivo: porcentaje, archivo actual y tiempo estimado", async () => {
    await resetApp();
    await drop(stage("PESADO_20261201.zip"));
    await row("PESADO_20261201.zip").waitFor();
    await extractButton().click();
    await page.getByText("Descomprimiendo…").waitFor();
    await page.getByText("Tiempo estimado").waitFor();
    await page.getByText("Transcurrido").waitFor();
    await page.getByRole("progressbar", { name: "Progreso total" }).first().waitFor();
    await page.getByRole("button", { name: "Nuevo lote" }).waitFor({ timeout: 90000 });
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(countFiles(path.join(DEST, "E2E", "PESADO")), 6);
  });

  it("cancelar a mitad de extracción", async () => {
    await resetApp();
    await drop(stage("PESADO_20261201.zip", "varios.zip"));
    await row("varios.zip").waitFor();
    await extractButton().click();
    await page.getByText("Descomprimiendo…").waitFor();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.getByText("Extracción cancelada").waitFor({ timeout: 30000 });
    await page.getByText("Cancelado").first().waitFor();
    assert.ok(!exists(DEST, "E2E", "Sin clasificar", "varios"), "el segundo zip no debe extraerse");
  });

  it("un zip cifrado sin contraseña se omite y el resto se extrae", async () => {
    await resetApp();
    await drop(stage("ACME_20261207.zip", "GLOBEX_20261201.zip"));
    await row("GLOBEX_20261201.zip").waitFor();
    await startExtraction();
    await page.getByText("Terminó, con pendientes").waitFor();
    await page.getByText("1 pendiente de contraseña").waitFor();
    assert.equal(countFiles(path.join(DEST, "E2E", "ACME")), 12);
    assert.ok(!exists(DEST, "E2E", "GLOBEX"));
  });

  it("contraseña incorrecta y reintento con la correcta", async () => {
    await resetApp();
    await drop(stage("GLOBEX_20261201.zip"));
    await passwordOf("GLOBEX_20261201.zip").fill("equivocada");
    await startExtraction();
    await page.getByText("Incorrecta", { exact: true }).waitFor();
    await page.getByText("Terminó, con pendientes").waitFor();
    assert.ok(!exists(DEST, "E2E", "GLOBEX"), "no escribe nada con la clave incorrecta");

    await passwordOf("GLOBEX_20261201.zip").fill("clave123");
    await page.getByRole("button", { name: /^Reintentar/ }).click();
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(countFiles(path.join(DEST, "E2E", "GLOBEX")), 9);
  });

  it("contraseña común para todos los cifrados", async () => {
    await resetApp();
    await drop(stage("GLOBEX_20261201.zip", "ACME_20261207.zip"));
    await page.getByText("1 zip cifrado sin contraseña").waitFor();
    await page.getByRole("textbox", { name: "Contraseña común para los archivos cifrados" }).fill("clave123");
    await page.getByRole("button", { name: "Aplicar" }).click();
    await page.getByText("1 zip cifrado sin contraseña").waitFor({ state: "detached" });
    await startExtraction();
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(countFiles(path.join(DEST, "E2E", "GLOBEX")), 9);
  });

  it("Reporte: el botón queda disponible al terminar y la escritura del CSV funciona de verdad", async () => {
    await resetApp();
    await drop(stage("varios.zip", "roto.zip"));
    await row("roto.zip").waitFor();
    await startExtraction();
    await page.getByRole("button", { name: "Reporte" }).waitFor();
    assert.ok(await page.getByRole("button", { name: "Reporte" }).isEnabled());

    // El diálogo nativo de guardar no se puede manejar desde fuera (el contenido del CSV lo cubre report.spec.ts);
    // aquí se comprueba el comando real que escribe el archivo.
    const csv = path.join(WORK, "reporte-e2e.csv");
    const result = await page.evaluate((target) => window.__TAURI_INTERNALS__.invoke("export_text", { path: target, content: '"Archivo";"Estado"\r\n"ñandú.zip";"Extraído"' }).then(() => "ok", (e) => String(e)), csv);
    assert.equal(result, "ok");
    const text = read(csv);
    assert.ok(text.startsWith("﻿"), "lleva BOM para que Excel respete los acentos");
    assert.ok(text.includes("ñandú.zip"));
  });

  it("nuevo lote después de terminar deja la pantalla limpia", async () => {
    await resetApp();
    await drop(stage("varios.zip"));
    await startExtraction();
    await page.getByRole("button", { name: "Nuevo lote" }).click();
    await page.getByText("Arrastra tus ZIP aquí").waitFor();
  });
});

