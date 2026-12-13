// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpaceWarningDialog } from "./SpaceWarningDialog";

afterEach(cleanup);

const GB = 1024 ** 3;

function setup(open = true, shortfall: { needed: number; free: number } | null = { needed: 3 * GB, free: GB }) {
  const onConfirm = vi.fn();
  const onOpenChange = vi.fn();
  render(<SpaceWarningDialog shortfall={shortfall} open={open} onOpenChange={onOpenChange} onConfirm={onConfirm} />);
  return { onConfirm, onOpenChange, user: userEvent.setup() };
}

describe("SpaceWarningDialog", () => {
  it("dice cuánto hace falta y cuánto hay libre", () => {
    setup();
    expect(screen.getByRole("alertdialog").textContent).toMatch(/3\.0 GB.*1\.0 GB/);
  });

  it("«Extraer igualmente» confirma y «Volver» no", async () => {
    const { user, onConfirm } = setup();
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(onConfirm).not.toHaveBeenCalled();
    cleanup();
    const otro = setup();
    await otro.user.click(screen.getByRole("button", { name: "Extraer igualmente" }));
    expect(otro.onConfirm).toHaveBeenCalledOnce();
  });

  it("no se muestra cerrado ni sin faltante", () => {
    setup(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    cleanup();
    setup(true, null);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
