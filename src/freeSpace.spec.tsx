// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { spaceShortfall, useFreeSpace, useSpaceGuard } from "./freeSpace";
import type { PreviewRow } from "./types";

vi.mock("./api", () => ({ api: { freeSpace: vi.fn() } }));

const DESTINO = String.raw`C:\Destino`;
const OTRO = String.raw`D:\Otro`;

const row = (uncompressedBytes: number, extra: Partial<PreviewRow> = {}): PreviewRow => ({
  path: `${uncompressedBytes}.zip`,
  fileName: `${uncompressedBytes}.zip`,
  sizeBytes: 1,
  entries: 1,
  uncompressedBytes,
  encrypted: false,
  format: "ZIP",
  label: "",
  rule: null,
  outDir: "",
  error: null,
  ...extra,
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
    expect(spaceShortfall([row(60), row(1000, { error: "dañado" })], 100)).toBeNull();
  });

  it("no cuenta los cifrados sin contraseña (se omiten), pero sí con ella", () => {
    const cifrado = row(1000, { encrypted: true });
    expect(spaceShortfall([row(60), cifrado], 100)).toBeNull();
    expect(spaceShortfall([row(60), cifrado], 100, { [cifrado.path]: "clave" })).toEqual({ needed: 1060, free: 100 });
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
    const { result } = renderHook(() => useFreeSpace(DESTINO, true));
    await waitFor(() => expect(result.current).toBe(123));
    expect(medir).toHaveBeenCalledWith(DESTINO);
  });

  it("no mide sin lote o sin destino", () => {
    renderHook(() => useFreeSpace(DESTINO, false));
    renderHook(() => useFreeSpace("   ", true));
    expect(medir).not.toHaveBeenCalled();
  });

  it("al cambiar el destino olvida el valor anterior hasta tener el nuevo", async () => {
    let resolverSegunda: (bytes: number) => void = () => undefined;
    medir.mockResolvedValueOnce(1).mockReturnValueOnce(new Promise((r) => (resolverSegunda = r)));
    const { result, rerender } = renderHook(({ d }) => useFreeSpace(d, true), { initialProps: { d: DESTINO } });
    await waitFor(() => expect(result.current).toBe(1));
    rerender({ d: OTRO });
    expect(result.current).toBeNull();
    await act(async () => resolverSegunda(2));
    expect(result.current).toBe(2);
  });

  it("ignora la respuesta tardía de un destino que ya no es el actual", async () => {
    let resolverVieja: (bytes: number) => void = () => undefined;
    medir.mockReturnValueOnce(new Promise((r) => (resolverVieja = r))).mockResolvedValueOnce(2);
    const { result, rerender } = renderHook(({ d }) => useFreeSpace(d, true), { initialProps: { d: DESTINO } });
    rerender({ d: OTRO });
    await waitFor(() => expect(result.current).toBe(2));
    await act(async () => resolverVieja(999));
    expect(result.current).toBe(2);
  });

  it("si no se puede medir, queda en null (sin aviso) y se deja constancia en la consola", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    medir.mockRejectedValue(new Error("falló"));
    const { result } = renderHook(() => useFreeSpace(DESTINO, true));
    await waitFor(() => expect(consola).toHaveBeenCalledWith(expect.stringMatching(/no se pudo medir/), expect.any(Error)));
    expect(result.current).toBeNull();
    consola.mockRestore();
  });

  it("si el sistema no informa el espacio (null), lo deja anotado y no avisa", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    medir.mockResolvedValue(null);
    const { result } = renderHook(() => useFreeSpace(DESTINO, true));
    await waitFor(() => expect(aviso).toHaveBeenCalled());
    expect(result.current).toBeNull();
    aviso.mockRestore();
  });
});

describe("useSpaceGuard", () => {
  const medir = vi.mocked(api.freeSpace);
  beforeEach(() => {
    medir.mockReset();
  });
  afterEach(cleanup);

  const guard = (rows: PreviewRow[], start: () => void, destination = DESTINO) =>
    renderHook((props: { rows: PreviewRow[]; destination: string }) =>
      useSpaceGuard({ rows: props.rows, passwords: {}, destination: props.destination, idle: true, start }),
    { initialProps: { rows, destination } });

  it("si cabe, inicia el lote sin preguntar", async () => {
    medir.mockResolvedValue(1000);
    const start = vi.fn();
    const { result } = guard([row(10)], start);
    await waitFor(() => expect(medir).toHaveBeenCalled());
    act(() => result.current.requestStart());
    expect(start).toHaveBeenCalledOnce();
    expect(result.current.confirming).toBe(false);
  });

  it("si no cabe, abre la confirmación y no inicia hasta confirmar", async () => {
    medir.mockResolvedValue(5);
    const start = vi.fn();
    const { result } = guard([row(10)], start);
    await waitFor(() => expect(result.current.shortfall).not.toBeNull());
    act(() => result.current.requestStart());
    expect(start).not.toHaveBeenCalled();
    expect(result.current.confirming).toBe(true);
  });

  it("si el faltante desaparece con la confirmación abierta, ésta se cierra y no reaparece sola", async () => {
    medir.mockResolvedValueOnce(5).mockResolvedValueOnce(1000).mockResolvedValueOnce(5);
    const { result, rerender } = guard([row(10)], vi.fn());
    await waitFor(() => expect(result.current.shortfall).not.toBeNull());
    act(() => result.current.requestStart());
    expect(result.current.confirming).toBe(true);

    rerender({ rows: [row(10)], destination: OTRO }); // otro destino con sitio de sobra
    await waitFor(() => expect(result.current.shortfall).toBeNull());
    expect(result.current.confirming).toBe(false);

    rerender({ rows: [row(10)], destination: DESTINO }); // vuelve a faltar: no se abre sola
    await waitFor(() => expect(result.current.shortfall).not.toBeNull());
    expect(result.current.confirming).toBe(false);
  });
});
