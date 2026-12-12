// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_VERSION } from "./appVersion";
import { AppSidebar, type View } from "./Sidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

beforeEach(() => {
  // Los tooltips de Radix miden con ResizeObserver, que jsdom no trae.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // jsdom no trae matchMedia; la barra lo usa para saber si la ventana es angosta.
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

interface Options {
  view?: View;
  running?: boolean;
  open?: boolean;
  historyCount?: number;
  profileCount?: number;
}

function setup({ view = "batch", running = false, open = true, historyCount = 0, profileCount = 0 }: Options = {}) {
  const onNavigate = vi.fn();
  render(
    <TooltipProvider>
      <SidebarProvider open={open}>
        <SidebarTrigger />
        <AppSidebar view={view} onNavigate={onNavigate} historyCount={historyCount} profileCount={profileCount} running={running} />
      </SidebarProvider>
    </TooltipProvider>,
  );
  return { onNavigate, user: userEvent.setup() };
}

const button = (name: RegExp | string) => screen.getByRole("button", { name });

describe("AppSidebar", () => {
  it("ofrece las cuatro secciones en el orden de los atajos, con su atajo visible", () => {
    setup();
    const labels = ["Nuevo lote", "Historial", "Perfiles", "Ayuda"];
    const buttons = screen.getAllByRole("button").filter((b) => labels.some((l) => b.textContent?.startsWith(l)));
    expect(buttons.map((b) => b.textContent)).toEqual(["Nuevo loteCtrl 1", "HistorialCtrl 2", "PerfilesCtrl 3", "AyudaCtrl 4"]);
  });

  it("agrupa las secciones en «Trabajo» y «Soporte» dentro de una navegación con nombre", () => {
    setup();
    const nav = screen.getByRole("navigation", { name: "Secciones" });
    const grupos = [...nav.querySelectorAll("[data-slot=sidebar-group]")].map((g) => ({
      etiqueta: g.querySelector("[data-slot=sidebar-group-label]")?.textContent,
      botones: g.querySelectorAll("button").length,
    }));
    expect(grupos).toEqual([
      { etiqueta: "Trabajo", botones: 3 },
      { etiqueta: "Soporte", botones: 1 },
    ]);
  });

  it("marca la sección actual con aria-current y data-active, y solo esa", () => {
    setup({ view: "history" });
    expect(button(/Historial/).getAttribute("aria-current")).toBe("page");
    expect(button(/Historial/).getAttribute("data-active")).toBe("true");
    expect(button(/Nuevo lote/).getAttribute("aria-current")).toBeNull();
    expect(button(/Nuevo lote/).getAttribute("data-active")).toBe("false");
  });

  it("muestra el número de lotes y de perfiles solo si hay alguno, con su texto para lectores de pantalla", () => {
    setup({ historyCount: 7, profileCount: 2 });
    expect(screen.getByLabelText("7 en el historial").textContent).toBe("7");
    expect(screen.getByLabelText("2 perfiles").textContent).toBe("2");
    cleanup();
    setup();
    expect(document.querySelectorAll("[aria-label$='en el historial'], [aria-label$='perfiles']").length).toBe(0);
  });

  it("navega a la sección pulsada", async () => {
    const { user, onNavigate } = setup();
    await user.click(button(/Historial/));
    expect(onNavigate).toHaveBeenLastCalledWith("history");
    await user.click(button(/Perfiles/));
    expect(onNavigate).toHaveBeenLastCalledWith("profiles");
    await user.click(button(/Ayuda/));
    expect(onNavigate).toHaveBeenLastCalledWith("docs");
    await user.click(button(/Nuevo lote/));
    expect(onNavigate).toHaveBeenLastCalledWith("batch");
  });

  it("muestra la versión de la aplicación y el atajo de la paleta; durante una extracción, el estado", () => {
    setup();
    expect(screen.getByText(`Versión ${APP_VERSION}`)).toBeTruthy();
    expect(screen.getByText("Ctrl K")).toBeTruthy();
    cleanup();
    setup({ running: true });
    expect(screen.getByText("Extrayendo…")).toBeTruthy();
    expect(screen.queryByText(`Versión ${APP_VERSION}`)).toBeNull();
  });

  it("el logo es decorativo: el nombre ya está en el texto de al lado", () => {
    setup();
    expect(document.querySelector("img[src='/app-icon.png']")?.getAttribute("alt")).toBe("");
  });
});

describe("AppSidebar plegada", () => {
  it("sigue teniendo los botones accesibles por nombre", () => {
    setup({ open: false });
    for (const name of ["Nuevo lote", "Historial", "Perfiles", "Ayuda"]) expect(button(new RegExp(name))).toBeTruthy();
  });

  it("las etiquetas de grupo no interceptan el puntero (la de «Soporte» se solapaba con el último botón y impedía pulsarlo)", () => {
    setup({ open: false });
    const labels = document.querySelectorAll("[data-slot=sidebar-group-label]");
    expect(labels.length).toBe(2);
    for (const label of labels) expect(label.className).toContain("group-data-[collapsible=icon]:pointer-events-none");
  });
});

describe("AppSidebar en ventana angosta", () => {
  const anchoOriginal = window.innerWidth;
  afterEach(() => {
    window.innerWidth = anchoOriginal;
  });

  it("es un panel que se cierra al elegir una sección", async () => {
    window.innerWidth = 500;
    const { user, onNavigate } = setup();
    expect(screen.queryByRole("navigation", { name: "Secciones" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /sidebar/i }));
    expect(screen.getByRole("navigation", { name: "Secciones" })).toBeTruthy();
    await user.click(button(/Historial/));
    expect(onNavigate).toHaveBeenCalledWith("history");
    expect(screen.queryByRole("navigation", { name: "Secciones" })).toBeNull();
  });
});
