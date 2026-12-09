import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APPDATA, DEST, drop, exists, goto, page, read, resetApp, row, stage, startExtraction, useApp, waitFor } from "./harness.mjs";

useApp();

describe("perfiles de etiquetado", () => {
  it("probador en vivo con la ruta resultante", async () => {
    await resetApp();
    await goto("profiles");
    await page.getByRole("button", { name: /Cliente y mes/ }).click();
    await page.getByRole("textbox", { name: "Nombre de archivo de prueba" }).fill("INITECH_20260930");
    await page.getByText("INITECH").first().waitFor();
    await page.getByText("2026-09").first().waitFor();
    await page.getByText("por la regla «Por cliente y mes»").waitFor();
    await page.getByRole("textbox", { name: "Nombre de archivo de prueba" }).fill("loquesea");
    await page.getByText("carpeta de respaldo").waitFor();
  });

  it("crear un perfil desde un ejemplo, usarlo en un lote y borrarlo", async () => {
    await resetApp({ profileId: null });
    await goto("profiles");
    await page.getByRole("button", { name: "Nuevo perfil" }).click();
    await page.getByRole("textbox", { name: "Nombre del perfil" }).fill("Mi perfil");
    await page.getByRole("button", { name: /Por cliente y mes/ }).click();
    await page.getByText("Regla 1").waitFor();
    await waitFor(() => JSON.parse(read(APPDATA, "profiles.json")).some((p) => p.name === "Mi perfil" && p.rules.length === 1), "perfil guardado en disco");

    await goto("batch");
    await page.getByRole("combobox", { name: "Perfil de etiquetado" }).click();
    await page.getByRole("option", { name: /Mi perfil/ }).click();
    await drop(stage("ACME_20261207.zip"));
    await row("ACME_20261207.zip").waitFor();
    await startExtraction();
    assert.ok(exists(DEST, "E2E", "ACME", "2026-12", "ACME_20261207"));

    await goto("profiles");
    await page.getByRole("button", { name: /Mi perfil/ }).click();
    await page.getByRole("button", { name: "Eliminar perfil" }).click();
    await page.getByRole("button", { name: "Eliminar", exact: true }).click();
    await waitFor(() => !JSON.parse(read(APPDATA, "profiles.json")).some((p) => p.name === "Mi perfil"), "perfil borrado en disco");
  });

  it("una expresión inválida se marca en el formulario", async () => {
    await resetApp();
    await goto("profiles");
    await page.getByRole("button", { name: /Cliente y mes/ }).click();
    await page.getByRole("textbox", { name: "Cuando el nombre coincide con" }).first().fill("([");
    await page.getByRole("alert").first().waitFor();
  });

  it("agregar y quitar reglas de un perfil", async () => {
    await resetApp();
    await goto("profiles");
    await page.getByRole("button", { name: /Cliente y mes/ }).click();
    await page.getByText("Regla 2").waitFor();
    await page.getByRole("button", { name: "Agregar regla" }).click();
    await page.getByText("Regla 3").waitFor();
    await page.getByRole("button", { name: /Eliminar la regla Nueva regla/ }).click();
    await waitFor(async () => (await page.getByText("Regla 3").count()) === 0, "regla quitada");
  });
});

