import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { APPDATA, countFiles, goto, page, passwordOf, read, resetApp, startExtraction, useApp, waitFor } from "./harness.mjs";

useApp();

const settingsOnDisk = () => JSON.parse(read(APPDATA, "settings.json"));
const welcome = () => page.getByText("Descomprime muchos zips, sin desorden");

describe("bienvenida", () => {
  it("la primera vez aparece, se recorre y no vuelve a salir", async () => {
    await resetApp({ onboarded: false });
    await welcome().waitFor();
    await page.getByText("Paso 1 de 3").waitFor();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByText("Así de simple").waitFor();
    await page.getByRole("button", { name: "Atrás" }).click();
    await welcome().waitFor();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByText("Todo listo para empezar").waitFor();
    await page.getByRole("button", { name: "Empezar sin ejemplo" }).click();
    await welcome().waitFor({ state: "detached" });
    await waitFor(() => settingsOnDisk().onboarded === true, "bienvenida marcada como vista");
    await page.reload();
    await page.getByText("Arrastra tus ZIP aquí").waitFor();
    assert.equal(await welcome().count(), 0, "no vuelve a aparecer");
  });

  it("Saltar la cierra y también se recuerda", async () => {
    await resetApp({ onboarded: false });
    await welcome().waitFor();
    await page.getByRole("button", { name: "Saltar" }).click();
    await welcome().waitFor({ state: "detached" });
    await waitFor(() => settingsOnDisk().onboarded === true, "bienvenida marcada como vista");
  });

  it("«Probar con un ejemplo» carga tres zips y se puede extraer con la contraseña indicada", async () => {
    const sample = path.join(os.tmpdir(), "DescompresorZip-ejemplo");
    const salida = path.join(sample, "salida");
    fs.rmSync(salida, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    await resetApp({ onboarded: false, destination: "", profileId: null, batchName: "" });
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Probar con un ejemplo" }).click();

    for (const zip of ["ACME_20261207.zip", "GLOBEX_20261201.zip", "factura_diciembre.zip"]) {
      await page.getByText(zip, { exact: true }).waitFor();
    }
    await page.getByText("GLOBEX_20261201.zip está cifrado").waitFor();
    await page.getByText("Su contraseña es ejemplo123").waitFor();

    const profiles = JSON.parse(read(APPDATA, "profiles.json"));
    assert.ok(profiles.some((p) => p.name === "Ejemplo: cliente y mes"), "deja un perfil de ejemplo");
    await waitFor(() => settingsOnDisk().destination === salida, "destino propuesto para el ejemplo");

    await passwordOf("GLOBEX_20261201.zip").fill("ejemplo123");
    await startExtraction();
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(countFiles(salida), 5 + 4 + 3);
  });

  it("no pisa un destino que el usuario ya eligió", async () => {
    await resetApp({ onboarded: false });
    const chosen = settingsOnDisk().destination;
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await page.getByRole("button", { name: "Probar con un ejemplo" }).click();
    await page.getByText("GLOBEX_20261201.zip", { exact: true }).waitFor();
    assert.equal(settingsOnDisk().destination, chosen);
  });
});

describe("ayuda", () => {
  it("la sección muestra los temas y cambia de uno a otro", async () => {
    await resetApp();
    await goto("docs");
    await page.getByRole("heading", { name: "Primeros pasos" }).waitFor();
    await page.getByRole("button", { name: "Etiquetas y perfiles" }).click();
    await page.getByRole("heading", { name: "Etiquetas y perfiles" }).waitFor();
    await page.getByText("Datos del nombre").waitFor();
    await page.getByRole("button", { name: /^Siguiente|Zips con contraseña/ }).last().click();
    await page.getByRole("heading", { name: "Zips con contraseña" }).waitFor();
  });

  it("el buscador filtra los temas y avisa si no hay resultados", async () => {
    await resetApp();
    await goto("docs");
    const search = page.getByRole("textbox", { name: "Buscar en la ayuda" });
    await search.fill("procesados");
    await page.getByRole("button", { name: "Si el archivo ya existe" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Atajos de teclado" }).count(), 0);
    await search.fill("zzzzqq");
    await page.getByText("Ningún tema coincide con tu búsqueda.").waitFor();
  });

  it("Ctrl+4 abre la ayuda y «Ver la bienvenida» la vuelve a mostrar", async () => {
    await resetApp();
    await page.keyboard.press("Control+4");
    await page.getByText("Cómo funciona cada parte").waitFor();
    await page.getByRole("button", { name: "Ver la bienvenida" }).click();
    await welcome().waitFor();
    await page.getByRole("button", { name: "Saltar" }).click();
    await welcome().waitFor({ state: "detached" });
  });

  it("«Probar con un ejemplo» desde la ayuda lleva al lote con los zips cargados", async () => {
    await resetApp();
    await goto("docs");
    await page.getByRole("button", { name: "Probar con un ejemplo" }).click();
    await page.getByText("ACME_20261207.zip", { exact: true }).waitFor();
    await page.getByText("Arrastra tus ZIP aquí").waitFor({ state: "detached" });
  });
});
