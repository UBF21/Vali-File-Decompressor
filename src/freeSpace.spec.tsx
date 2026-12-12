// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { spaceShortfall, useFreeSpace } from "./freeSpace";
import type { PreviewRow } from "./types";

vi.mock("./api", () => ({ api: { freeSpace: vi.fn() } }));

const row = (uncompressedBytes: number, error: string | null = null): PreviewRow => ({
  path: "a.zip",
  fileName: "a.zip",
  sizeBytes: 1,
  entries: 1,
  uncompressedBytes,
  encrypted: false,
  format: "ZIP",
  label: "",
  rule: null,
  outDir: "",
  error,
});

describe("spaceShortfall", () => {
  it("avisa solo si lo que ocupa el lote supera lo libre, con las dos cifras", () => {
    expect(spaceShortfall([row(60), row(50)], 100)).toEqual({ needed: 110, free: 100 });
  });

  it("no avisa si cabe, ni en el caso justo", () => {
    expect(spaceShortfall([row(60), row(40)], 100)).toBeNull();
    expect(spaceShortfall([], 0)).toBeNull();
  });

  it("no cuenta los archivos con error: no se van a extraer", () => {
    expect(spaceShortfall([row(60), row(1000, "dañado")], 100)).toBeNull();
  });

  it("no avisa si no se sabe cuánto hay libre", () => {
    expect(spaceShortfall([row(10 ** 12)], null)).toBeNull();
  });
});

describe("useFreeSpace", () => {
  const medir = vi.mocked(api.freeSpace);
  beforeEach(() => {
    medir.mockReset();
  });
  afterEach(cleanup);

  it("mide el destino mientras hay un lote por revisar", async () => {
    medir.mockResolvedValue(123);
    const { result } = renderHook(() => useFreeSpace("C:\Destino", true));
    await waitFor(() => expect(result.current).toBe(123));
    expect(medir).toHaveBeenCalledWith("C:\Destino");
  });

  it("no mide sin lote o sin destino", () => {
    renderHook(() => useFreeSpace("C:\Destino", false));
    renderHook(() => useFreeSpace("   ", true));
    expect(medir).not.toHaveBeenCalled();
  });

  it("vuelve a medir al cambiar el destino", async () => {
    medir.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const { result, rerender } = renderHook(({ d }) => useFreeSpace(d, true), { initialProps: { d: "C:\A" } });
    await waitFor(() => expect(result.current).toBe(1));
    rerender({ d: "D:\B" });
    await waitFor(() => expect(result.current).toBe(2));
  });

  it("si no se puede medir, queda en null (sin aviso) y se deja constancia en la consola", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    medir.mockRejectedValue(new Error("falló"));
    const { result } = renderHook(() => useFreeSpace("C:\Destino", true));
    await waitFor(() => expect(consola).toHaveBeenCalledWith(expect.stringMatching(/no se pudo medir/), expect.any(Error)));
    expect(result.current).toBeNull();
    consola.mockRestore();
  });
});
