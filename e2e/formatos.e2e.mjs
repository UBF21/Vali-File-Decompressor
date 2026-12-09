// Pruebas reales con 7-Zip (.7z) y WinRAR (.rar), con y sin contraseña, mezclados con ZIP, en la app de verdad.
import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { APPDATA, DEST, countFiles, drop, exists, page, passwordOf, read, resetApp, row, stage, startExtraction, useApp, waitFor } from "./harness.mjs";

useApp();

const ACME = "ACME_20261207.zip";
const DATOS = "DATOS_20261201.7z"; // 7z sin clave, 4 archivos
const SIETE = "SIETE_20261202.7z"; // 7z con clave «clave7z», nombres visibles, 5 archivos
const OCULTO = "OCULTO_20261203.7z"; // 7z con clave «oculta7» y nombres cifrados, 3 archivos
const PLANO = "PLANO_20261204.rar"; // rar sin clave: .gitignore
const SECRETO = "SECRETO_20261205.rar"; // rar con clave «unrar»
const ESCONDIDO = "ESCONDIDO_20261206.rar"; // rar con clave «password» y nombres cifrados
const PASSWORD = { [SIETE]: "clave7z", [OCULTO]: "oculta7", [SECRETO]: "unrar", [ESCONDIDO]: "password" };
const GITIGNORE = "target\nCargo.lock\n";

const historyOnDisk = () => JSON.parse(read(APPDATA, "history.json"));
const statusesOnDisk = async () => {
  await waitFor(() => historyOnDisk().length > 0, "lote guardado en el historial");
  return Object.fromEntries(historyOnDisk()[0].results.map((r) => [r.fileName, r.status]));
};
async function fillPasswords(...names) {
  for (const n of names) await passwordOf(n).fill(PASSWORD[n]);
}
const out = (...parts) => path.join(DEST, "E2E", ...parts);

describe("7z y rar reales", () => {
  it("se listan con su formato y los cifrados piden clave; los de nombres cifrados dicen «contenido oculto»", async () => {
    await resetApp();
    await drop(stage(ACME, DATOS, SIETE, OCULTO, PLANO, SECRETO, ESCONDIDO));
    await row(ESCONDIDO).waitFor();
    await page.getByText("4 zips cifrados sin contraseña").waitFor();
    assert.ok(await page.getByText(/7z · 4 archivos/).first().isVisible(), "el .7z muestra su formato y su conteo");
    assert.ok(await page.getByText(/RAR · 1 archivo/).first().isVisible(), "el .rar muestra su formato y su conteo");
    assert.equal(await page.getByText(/contenido oculto hasta tener la clave/).count(), 2, "los dos con nombres cifrados");
  });

  it("un lote con ZIP, 7z y RAR (con y sin clave, con nombres cifrados) se extrae completo", async () => {
    await resetApp();
    await drop(stage(ACME, DATOS, SIETE, OCULTO, PLANO, SECRETO, ESCONDIDO));
    await row(ESCONDIDO).waitFor();
    await fillPasswords(SIETE, OCULTO, SECRETO, ESCONDIDO);
    await page.getByText(/zips? cifrados? sin contraseña/).waitFor({ state: "detached" });
    await startExtraction();

    assert.deepEqual(await statusesOnDisk(), { [ACME]: "done", [DATOS]: "done", [SIETE]: "done", [OCULTO]: "done", [PLANO]: "done", [SECRETO]: "done", [ESCONDIDO]: "done" });
    assert.equal(countFiles(out("ACME")), 12);
    assert.equal(countFiles(out("DATOS")), 4);
    assert.equal(countFiles(out("SIETE")), 5);
    assert.equal(countFiles(out("OCULTO")), 3);
    assert.equal(read(out("SIETE", "2026-12", "SIETE_20261202", "siete", "doc_03.txt")), "siete #3");
    assert.equal(read(out("OCULTO", "2026-12", "OCULTO_20261203", "oculto", "doc_02.txt")), "oculto #2");
    for (const [client, month, name] of [["PLANO", "2026-12", PLANO], ["SECRETO", "2026-12", SECRETO], ["ESCONDIDO", "2026-12", ESCONDIDO]]) {
      assert.equal(read(out(client, month, name.replace(/\.rar$/, ""), ".gitignore")), GITIGNORE, name);
    }
  });

  it("claves incorrectas en 7z y RAR: no escriben nada y se corrigen con «Reintentar»", async () => {
    await resetApp();
    await drop(stage(SIETE, OCULTO, SECRETO, ESCONDIDO));
    await row(ESCONDIDO).waitFor();
    for (const n of [SIETE, OCULTO, SECRETO, ESCONDIDO]) await passwordOf(n).fill("equivocada");
    await startExtraction();
    await page.getByText("Terminó, con pendientes").waitFor();
    assert.equal(await page.getByText("Incorrecta", { exact: true }).count(), 4);
    assert.ok(!exists(DEST, "E2E"), "ninguna clave incorrecta deja archivos");

    await fillPasswords(SIETE, OCULTO, SECRETO, ESCONDIDO);
    await page.getByRole("button", { name: /^Reintentar/ }).click();
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(countFiles(out("SIETE")), 5);
    assert.equal(countFiles(out("OCULTO")), 3);
    assert.equal(countFiles(out("SECRETO")) + countFiles(out("ESCONDIDO")), 2);
  });

  it("al soltar una carpeta se encuentran los .zip, .7z y .rar que contiene", async () => {
    await resetApp();
    const files = stage(ACME, DATOS, PLANO, "varios.zip");
    await drop([path.dirname(files[0])]);
    await row(PLANO).waitFor();
    await row(DATOS).waitFor();
    await row(ACME).waitFor();
    await startExtraction();
    assert.deepEqual(await statusesOnDisk(), { [ACME]: "done", [DATOS]: "done", [PLANO]: "done", "varios.zip": "done" });
  });

  it("un .7z o .rar dañado se marca y no frena a los demás", async () => {
    await resetApp();
    await drop(stage("corrupto.rar", "corrupto.7z", DATOS));
    await row(DATOS).waitFor();
    await page.getByText("Dañados").first().waitFor();
    await startExtraction();
    assert.equal((await statusesOnDisk())[DATOS], "done");
    assert.equal(countFiles(out("DATOS")), 4);
  });

  it("al mover originales, el .7z y el .rar conservan su extensión en «procesados»", async () => {
    await resetApp({ moveOriginals: true });
    const [seven, rar] = stage(DATOS, PLANO);
    await drop([seven, rar]);
    await row(PLANO).waitFor();
    await startExtraction();
    const folder = path.dirname(seven);
    await waitFor(() => exists(folder, "procesados", DATOS) && exists(folder, "procesados", PLANO), "originales movidos con su extensión");
    assert.ok(!exists(seven) && !exists(rar));
  });

  it("«Todo junto» mezcla ZIP, 7z y RAR en una sola carpeta", async () => {
    await resetApp({ layout: "merged", profileId: null, batchFolder: false });
    await drop(stage(ACME, DATOS, PLANO));
    await row(PLANO).waitFor();
    await startExtraction();
    await page.getByText("Todo extraído correctamente").waitFor();
    assert.equal(countFiles(DEST), 12 + 4 + 1);
    assert.equal(read(DEST, ".gitignore"), GITIGNORE);
  });
});
