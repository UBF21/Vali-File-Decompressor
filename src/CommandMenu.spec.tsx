// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "next-themes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandMenu } from "./CommandMenu";
import { SECTIONS, shortcutOf } from "./sections";

beforeEach(() => {
  // cmdk mide y desplaza con APIs que jsdom no trae.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => undefined;
  window.matchMedia ??= vi.fn().mockImplementation((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

function setup() {
  const onNavigate = vi.fn();
  render(
    <ThemeProvider attribute="class">
      <CommandMenu
        open
        onOpenChange={() => undefined}
        profiles={[]}
        canStart={false}
        onNavigate={onNavigate}
        onAddFiles={() => undefined}
        onAddFolder={() => undefined}
        onStart={() => undefined}
        onReset={() => undefined}
        onSelectProfile={() => undefined}
        onTrySample={() => undefined}
        onShowWelcome={() => undefined}
      />
    </ThemeProvider>,
  );
  return { onNavigate, user: userEvent.setup() };
}

describe("CommandMenu", () => {
  it("ofrece «Ir a» cada sección, con su atajo, tal como salen de SECTIONS", () => {
    setup();
    for (const { id, title } of SECTIONS) {
      const item = screen.getByText(title).closest("[cmdk-item]");
      expect(item?.textContent).toContain(shortcutOf(id));
    }
  });

  it("navega a la sección elegida", async () => {
    const { user, onNavigate } = setup();
    await user.click(screen.getByText(SECTIONS[1].title));
    expect(onNavigate).toHaveBeenCalledWith(SECTIONS[1].id);
  });
});
