// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionBar } from "./ActionBar";
import type { PreviewRow } from "./types";

afterEach(cleanup);

const GB = 1024 ** 3;
const row: PreviewRow = {
  path: "a.zip", fileName: "a.zip", sizeBytes: 1, entries: 1, uncompressedBytes: 1, encrypted: false,
  format: "ZIP", label: "", rule: null, outDir: "", error: null,
};

function bar(shortfall: { needed: number; free: number } | null, extra: Partial<Parameters<typeof ActionBar>[0]> = {}) {
  render(
    <ActionBar
      phase="idle" rows={[row]} destinationMissing={false} shortfall={shortfall} missingPassword={0} completed={0}
      total={1} overall={0} pending={0} canRetry={false} canExport={false} onStart={vi.fn()} onCancel={vi.fn()}
      onRetry={vi.fn()} onExport={vi.fn()} onOpen={vi.fn()} onReset={vi.fn()} {...extra}
    />,
  );
}

describe("ActionBar y el espacio libre", () => {
  it("avisa con las cifras cuando el lote no cabe, y deja extraer", () => {
    bar({ needed: 3 * GB, free: GB });
    expect(screen.getByText(/Puede faltar espacio/).textContent).toMatch(/3\.0 GB.*1\.0 GB/);
    expect((screen.getByRole("button", { name: /Extraer/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("no dice nada de espacio si cabe", () => {
    bar(null);
    expect(screen.queryByText(/espacio/i)).toBeNull();
    expect(screen.getByText(/listo/)).toBeTruthy();
  });

  it("la falta de destino tiene prioridad sobre el aviso de espacio", () => {
    bar({ needed: 3 * GB, free: GB }, { destinationMissing: true });
    expect(screen.getByText(/Elige una carpeta destino/)).toBeTruthy();
    expect(screen.queryByText(/Puede faltar espacio/)).toBeNull();
  });
});
