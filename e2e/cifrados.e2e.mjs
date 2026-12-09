// Pruebas reales con zips cifrados (AES-256, AES-128 y ZipCrypto clásico) y sin cifrar, en la app de verdad.
import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { APPDATA, DEST, countFiles, drop, exists, goto, page, passwordOf, read, resetApp, row, stage, startExtraction, useApp, waitFor } from "./harness.mjs";

useApp();

const ACME = "ACME_20261207.zip";
const GLOBEX = "GLOBEX_20261201.zip"; // AES-256, «clave123», 9 archivos
const INITECH = "INITECH_20261115.zip"; // AES-128, «otra789», 6 archivos
const LEGACY = "LEGACY_20261110.zip"; // ZipCrypto, «vieja456», nota.txt
const ACENTOS = "ñandú_20261120.zip"; // sin cifrar, nombres con acentos, 3 archivos
const PASSWORD = { [GLOBEX]: "clave123", [INITECH]: "otra789", [LEGACY]: "vieja456" };

const historyOnDisk = () => JSON.parse(read(APPDATA, "history.json"));
const statusesOnDisk = async () => {
  await waitFor(() => historyOnDisk().length > 0, "lote guardado en el historial");
  return Object.fromEntries(historyOnDisk()[0].results.map((r) => [r.fileName, r.status]));
};
// Uno por uno, como lo haría una persona.
async function fillPasswords(...names) {
  for (const n of names) await passwordOf(n).fill(PASSWORD[n]);
}

describe("cifrados reales", () => {
  it("un lote con todos los tipos: AES-256, AES-128, ZipCrypto, sin cifrar, vacío y dañado", async () => {
    await resetApp();
    await drop(stage(ACME, GLOBEX, INITECH, LEGACY, "roto.zip", "vacio.zip", ACENTOS));
    await row(ACENTOS).waitFor();
    await page.getByText("3 zips cifrados sin contraseña").waitFor();

    await fillPasswords(GLOBEX, INITECH, LEGACY);
    await page.getByText("3 zips cifrados sin contraseña").waitFor({ state: "detached" });
    await startExtraction();

    assert.deepEqual(await statusesOnDisk(), { [ACME]: "done", [GLOBEX]: "done", [INITECH]: "done", [LEGACY]: "done", "vacio.zip": "done", [ACENTOS]: "done", "roto.zip": "error" });
    const e2e = path.join(DEST, "E2E");
    assert.equal(countFiles(path.join(e2e, "ACME")), 12);
    assert.equal(countFiles(path.join(e2e, "GLOBEX")), 9);
    assert.equal(countFiles(path.join(e2e, "INITECH")), 6);
    assert.equal(read(e2e, "LEGACY", "2026-11", "LEGACY_20261110", "nota.txt"), "hola legacy\r\n");
    assert.equal(read(e2e, "ñandú", "2026-11", "ñandú_20261120", "niño", "acta ñandú.txt"), "acta");
    assert.ok(!exists(e2e, "roto"), "el zip dañado se descarta desde la vista previa y no deja carpeta");
  });

  it("clave común equivocada para algunos: solo esos fallan y se corrigen uno por uno al reintentar", async () => {
    await resetApp();
    await drop(stage(ACME, GLOBEX, INITECH, LEGACY));
    await row(LEGACY).waitFor();
    await page.getByRole("textbox", { name: "Contraseña común para los archivos cifrados" }).fill("clave123");
    await page.getByRole("button", { name: "Aplicar" }).click();
    await startExtraction();

    await page.getByText("Terminó, con pendientes").waitFor();
    assert.equal(await page.getByText("Incorrecta", { exact: true }).count(), 2, "INITECH y LEGACY no usan esa clave");
    assert.equal(countFiles(path.join(DEST, "E2E", "GLOBEX")), 9, "el que sí coincide se extrajo");
    assert.ok(!exists(DEST, "E2E", "INITECH") && !exists(DEST, "E2E", "LEGACY"));

    await fillPasswords(INITECH, LEGACY);
    await page.getByRole("button", { name: /^Reintentar/ }).click();
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(countFiles(path.join(DEST, "E2E", "INITECH")), 6);
    assert.equal(countFiles(path.join(DEST, "E2E", "GLOBEX")), 9, "reintentar no duplica lo ya extraído");
    assert.ok(!exists(DEST, "E2E", "GLOBEX", "2026-12", "GLOBEX_20261201 (1)"));
  });

  it("ZipCrypto: clave incorrecta no escribe nada y luego la correcta extrae el contenido exacto", async () => {
    await resetApp();
    await drop(stage(LEGACY));
    await passwordOf(LEGACY).fill("mala");
    await startExtraction();
    await page.getByText("Incorrecta", { exact: true }).waitFor();
    assert.ok(!exists(DEST, "E2E", "LEGACY"));

    await fillPasswords(LEGACY);
    await page.getByRole("button", { name: /^Reintentar/ }).click();
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(read(DEST, "E2E", "LEGACY", "2026-11", "LEGACY_20261110", "nota.txt"), "hola legacy\r\n");
  });

  it("al mover originales solo se mueven los que se extrajeron; los pendientes se quedan", async () => {
    await resetApp({ moveOriginals: true });
    const [acme, globex, legacy] = stage(ACME, GLOBEX, LEGACY);
    await drop([acme, globex, legacy]);
    await row(LEGACY).waitFor();
    await passwordOf(GLOBEX).fill(PASSWORD[GLOBEX]);
    await passwordOf(LEGACY).fill("incorrecta");
    await startExtraction();

    const folder = path.dirname(acme);
    await waitFor(() => exists(folder, "procesados", ACME) && exists(folder, "procesados", GLOBEX), "originales exitosos movidos");
    assert.ok(exists(legacy), "el de clave incorrecta sigue en su lugar");
    assert.ok(!exists(folder, "procesados", LEGACY));
    assert.ok(!exists(acme) && !exists(globex));
  });

  it("«Todo junto» mezcla cifrados y sin cifrar en una sola carpeta, sin perder archivos", async () => {
    await resetApp({ layout: "merged", profileId: null, batchFolder: false });
    await page.getByRole("radio", { name: /Todo junto/ }).click();
    await drop(stage(ACME, "ACME_20261105.zip", GLOBEX, ACENTOS));
    await row(ACENTOS).waitFor();
    await passwordOf(GLOBEX).fill(PASSWORD[GLOBEX]);
    await startExtraction();
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(countFiles(DEST), 12 + 7 + 9 + 3);
    assert.ok(exists(DEST, "globex", "doc_00.txt") && exists(DEST, "acme-dic", "doc_00.txt") && exists(DEST, "niño", "acta ñandú.txt"));
  });

  it("lo pendiente por contraseña queda registrado en el historial y se ve en la pantalla", async () => {
    await resetApp();
    await drop(stage(ACME, GLOBEX));
    await row(GLOBEX).waitFor();
    await startExtraction();
    assert.deepEqual(await statusesOnDisk(), { [ACME]: "done", [GLOBEX]: "needs-password" });

    await goto("history");
    await page.getByText("1 de 2 zips ·").first().waitFor();
    await page.getByText("Requiere contraseña").first().waitFor();
    await page.getByText(GLOBEX, { exact: true }).first().waitFor();
  });

  it("un zip vacío y uno dañado no frenan a los cifrados que van detrás", async () => {
    await resetApp();
    await drop(stage("vacio.zip", "roto.zip", INITECH));
    await row(INITECH).waitFor();
    await passwordOf(INITECH).fill(PASSWORD[INITECH]);
    await startExtraction();
    assert.deepEqual(await statusesOnDisk(), { "vacio.zip": "done", [INITECH]: "done", "roto.zip": "error" });
    assert.equal(countFiles(path.join(DEST, "E2E", "INITECH")), 6);
  });
});
