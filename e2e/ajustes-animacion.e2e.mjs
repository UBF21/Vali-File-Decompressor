import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { drop, page, resetApp, row, settingsToggle, stage, useApp, sleep } from "./harness.mjs";
useApp();
describe("animación de ajustes", () => {
  it("al ocultar y mostrar los ajustes no aparece ninguna barra mientras carga el esqueleto, ni scroll horizontal nunca", async () => {
    await resetApp();
    await drop(stage("ACME_20261207.zip", "GLOBEX_20261201.zip"));
    await row("GLOBEX_20261201.zip").waitFor();
    await settingsToggle().click(); // ocultar
    await sleep(600);
    await page.evaluate(() => {
      window.__seen = [];
      const probe = () => {
        const hits = [];
        for (const n of document.querySelectorAll("*")) {
          const cs = getComputedStyle(n);
          const status = document.querySelector("[aria-label=\"Cargando ajustes\"]");
          const pane = status?.closest("[data-panel]");
          const loading = !!pane && (pane === n || pane.contains(n));
          if (n.hasAttribute("data-orientation") && n.getAttribute("data-state") === "visible" && (loading || n.getAttribute("data-orientation") === "horizontal")) hits.push(`barra ${n.getAttribute("data-orientation")}${loading ? " (con esqueleto)" : ""}`);
          if (loading && n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(cs.overflowY) && n.clientHeight > 0) hits.push(`scroll vertical con esqueleto ${n.tagName}.${String(n.className).slice(0, 40)}`);
          if (n.scrollWidth > n.clientWidth + 1 && /(auto|scroll)/.test(cs.overflowX) && n.clientWidth > 0) hits.push(`scroll ${n.tagName}.${String(n.className).slice(0, 50)} sw=${n.scrollWidth} cw=${n.clientWidth}`);
        }
        const de = document.documentElement;
        if (de.scrollWidth > de.clientWidth + 1) hits.push("DOC " + de.scrollWidth);
        if (hits.length) window.__seen.push(...hits);
      };
      window.__iv = setInterval(probe, 16);
    });
    await settingsToggle().click(); // mostrar
    await sleep(1200);
    const seen = await page.evaluate(() => { clearInterval(window.__iv); return [...new Set(window.__seen)]; });
    assert.deepEqual(seen, [], `barra de desplazamiento no esperada: ${seen.join(" | ")}`);
  });
});
