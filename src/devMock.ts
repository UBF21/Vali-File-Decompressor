/**
 * Solo desarrollo: simula el backend de Tauri para poder ver y probar la interfaz en un navegador normal.
 * Se activa automáticamente cuando la página no corre dentro de Tauri.
 */
import { emit } from "@tauri-apps/api/event";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type { JobConfig, PreviewRow, Progress } from "./types";

const DEMO_ZIPS = [
  { name: "ACME_20261207.zip", size: 4_820_000, entries: 42, encrypted: false },
  { name: "ACME_20261105.zip", size: 3_110_000, entries: 28, encrypted: false },
  { name: "GLOBEX_20261201.zip", size: 12_400_000, entries: 96, encrypted: true },
  { name: "factura_diciembre.zip", size: 920_000, entries: 8, encrypted: false },
  { name: "varios.zip", size: 1_540_000, entries: 15, encrypted: false },
  { name: "INITECH_20261115.7z", size: 2_260_000, entries: 31, encrypted: false },
  { name: "LEGACY_20261110.rar", size: 5_730_000, entries: 0, encrypted: true },
  { name: "roto.zip", size: 19, entries: 0, encrypted: false, error: "ZIP dañado o no válido" },
];

const DEMO_PROFILE = {
  id: "demo",
  name: "Cliente y mes",
  fallbackFolder: "Sin clasificar",
  rules: [
    { id: "r1", name: "Por cliente y mes", pattern: String.raw`^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})`, folder: "{cliente}/{anio}-{mes}" },
    { id: "r2", name: "Facturas", pattern: "factura", folder: "Facturas" },
  ],
};

const MORE_PROFILES = [
  {
    id: "demo-fechas",
    name: "Por año y trimestre",
    fallbackFolder: "Sin fecha",
    rules: [
      { id: "f1", name: "Fecha en el nombre", pattern: String.raw`(?P<anio>\d{4})(?P<mes>\d{2})(?P<dia>\d{2})`, folder: "{anio}/{mes}" },
    ],
  },
  {
    id: "demo-contabilidad",
    name: "Contabilidad",
    fallbackFolder: "Por revisar",
    rules: [
      { id: "c1", name: "Facturas de proveedor", pattern: String.raw`^FAC_(?P<proveedor>[^_]+)`, folder: "Facturas/{proveedor}" },
      { id: "c2", name: "Notas de crédito", pattern: String.raw`^NC_(?P<cliente>[^_]+)`, folder: "Notas de crédito/{cliente}" },
      { id: "c3", name: "Extractos bancarios", pattern: "extracto", folder: "Bancos" },
    ],
  },
];

const day = (daysAgo: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 12, 0, 0);
  return d.toISOString();
};

const item = (fileName: string, label: string, files: number, status = "done", message: string | null = null) => ({
  path: `C:\\Descargas\\${fileName}`,
  fileName,
  label,
  status,
  files,
  skipped: 0,
  message,
  outDir: `C:\\Documentos\\Descomprimidos\\${label}`,
});

const DEMO_HISTORY = [
  {
    id: "h1",
    date: day(0, 9),
    batchRoot: "C:\\Documentos\\Descomprimidos\\Lote_2026-12-07",
    cancelled: false,
    results: [item("ACME_20261207.zip", "ACME/2026-12", 42), item("GLOBEX_20261201.zip", "GLOBEX/2026-12", 96), item("factura_diciembre.zip", "Facturas", 8)],
  },
  {
    id: "h2",
    date: day(1, 16),
    batchRoot: "C:\\Documentos\\Descomprimidos\\Lote_2026-12-06",
    cancelled: false,
    results: [
      item("ACME_20261105.zip", "ACME/2026-11", 28),
      item("INITECH_20261130.zip", "INITECH/2026-11", 61),
      item("varios.zip", "Sin clasificar", 15, "needs-password", "Requiere contraseña"),
      item("roto.zip", "Sin clasificar", 0, "error", "ZIP dañado o no válido"),
    ],
  },
  {
    id: "h3",
    date: day(3, 11),
    batchRoot: "C:\\Documentos\\Descomprimidos\\Lote_2026-12-04",
    cancelled: true,
    results: [item("FAC_PROVEEDOR1_001.zip", "Facturas/PROVEEDOR1", 120), item("FAC_PROVEEDOR2_002.zip", "Facturas/PROVEEDOR2", 0, "cancelled")],
  },
  {
    id: "h4",
    date: day(9, 10),
    batchRoot: "C:\\Documentos\\Descomprimidos\\Lote_2026-11-28",
    cancelled: false,
    results: [item("extracto_noviembre.zip", "Bancos", 12), item("NC_ACME_77.zip", "Notas de crédito/ACME", 5), item("NC_GLOBEX_78.zip", "Notas de crédito/GLOBEX", 7)],
  },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function labelFor(stem: string, config: JobConfig): { label: string; rule: string | null } {
  for (const rule of config.rules) {
    const js = rule.pattern.replace(/\(\?P</g, "(?<");
    const m = new RegExp(js, "i").exec(stem);
    if (!m) continue;
    const label = rule.folder.replace(/\{(\w+)\}/g, (_, k: string) => m.groups?.[k] ?? "");
    return { label, rule: rule.name };
  }
  return { label: config.rules.length ? config.fallbackFolder : "", rule: null };
}

function previewRows(paths: string[], config: JobConfig): PreviewRow[] {
  return paths.map((path) => {
    const info = DEMO_ZIPS.find((z) => path.endsWith(z.name)) ?? DEMO_ZIPS[0];
    const stem = info.name.replace(/\.(zip|7z|rar)$/i, "");
    const { label, rule } = labelFor(stem, config);
    return {
      path,
      fileName: info.name,
      sizeBytes: info.size,
      entries: info.entries,
      uncompressedBytes: info.size * 2,
      encrypted: info.encrypted,
      format: /\.7z$/i.test(info.name) ? "7z" : /\.rar$/i.test(info.name) ? "RAR" : "ZIP",
      label,
      rule,
      outDir: `${config.destination}\\${label}`,
      error: "error" in info ? (info.error ?? null) : null,
    };
  });
}

async function simulateExtract(items: string[], config: JobConfig, passwords: Record<string, string>) {
  const results = [];
  for (const [index, path] of items.entries()) {
    const info = DEMO_ZIPS.find((z) => path.endsWith(z.name)) ?? DEMO_ZIPS[0];
    const total = info.entries;
    if (info.encrypted && !passwords[path]) {
      const p: Progress = { index, path, status: "needs-password", doneFiles: 0, totalFiles: 0, message: "Requiere contraseña", outDir: null };
      await emit("extract-progress", p);
      results.push({ path, status: p.status, files: 0, skipped: 0, message: p.message, outDir: null });
      continue;
    }
    for (let done = 0; done <= total; done += Math.max(1, Math.ceil(total / 12))) {
      await emit("extract-progress", { index, path, status: "running", doneFiles: Math.min(done, total), totalFiles: total, message: null, outDir: null });
      await wait(450);
    }
    const out = `${config.destination}\\demo`;
    await emit("extract-progress", { index, path, status: "done", doneFiles: total, totalFiles: total, message: null, outDir: out });
    results.push({ path, status: "done", files: total, skipped: 0, message: null, outDir: out });
  }
  await emit("extract-finished", { batchRoot: `${config.destination}\\Lote_demo`, cancelled: false, results });
}

/** Equivale a guardar el archivo: el navegador lo descarga con el nombre indicado. */
function downloadText(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name.split(/[\\/]/).pop() });
  link.click();
  URL.revokeObjectURL(url);
}

export async function installMock() {
  mockWindows("main");
  mockIPC(
    (cmd, args) => {
      const a = (args ?? {}) as Record<string, unknown>;
      switch (cmd) {
        case "load_store": {
          const stored = (data: unknown) => ({ data, notice: null });
          if (a.name === "settings") return stored({ destination: "C:\\Documentos\\Descomprimidos", profileId: "demo" });
          if (a.name === "profiles") return stored([DEMO_PROFILE, ...MORE_PROFILES]);
          if (a.name === "history") return stored(DEMO_HISTORY);
          return stored(null);
        }
        case "expand_paths":
          // Una carpeta se expande a los zips que contiene, como hace el motor real.
          return (a.paths as string[]).flatMap((p) => (/\.zip$/i.test(p) ? [p] : DEMO_ZIPS.map((z) => `${p}\\${z.name}`)));
        case "preview_zips":
          return previewRows(a.items as string[], a.config as JobConfig);
        case "free_space": {
          // `?libre=<bytes>` simula un destino con poco espacio para ver el aviso en el navegador.
          const simulated = Number(new URLSearchParams(location.search).get("libre"));
          return Number.isFinite(simulated) && simulated > 0 ? simulated : 500 * 1024 ** 3;
        }
        case "validate_pattern":
          return null;
        case "test_label": {
          const rules = a.rules as JobConfig["rules"];
          const r = labelFor(String(a.name), { rules, fallbackFolder: String(a.fallback) } as JobConfig);
          return { label: r.label, rule: r.rule };
        }
        case "start_extract": {
          const req = a.request as { items: string[]; config: JobConfig; passwords: Record<string, string> };
          void simulateExtract(req.items, req.config, req.passwords);
          return null;
        }
        case "plugin:dialog|save":
          // Sin diálogo nativo en el navegador: se elige el nombre sugerido y el CSV se descarga.
          return (a.options as { defaultPath?: string } | undefined)?.defaultPath ?? "reporte.csv";
        case "export_text":
          downloadText(String(a.path), `﻿${String(a.content)}`);
          return null;
        case "create_sample_zips":
          return {
            paths: ["ACME_20261207.zip", "GLOBEX_20261201.zip", "factura_diciembre.zip"].map((n) => `C:\\Temp\\DescompresorZip-ejemplo\\${n}`),
            password: "ejemplo123",
            encrypted: "GLOBEX_20261201.zip",
            destination: "C:\\Temp\\DescompresorZip-ejemplo\\salida",
          };
        case "plugin:dialog|open":
          if ((a.options as { directory?: boolean } | undefined)?.directory) return "C:\\Descargas\\Lote";
          return DEMO_ZIPS.map((z) => `C:\\Descargas\\${z.name}`);
        default:
          return null;
      }
    },
    { shouldMockEvents: true },
  );
}
