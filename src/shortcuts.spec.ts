import { describe, expect, it } from "vitest";
import { comboOf } from "./shortcuts";

const key = (k: string, mods: Partial<KeyboardEvent> = {}) =>
  comboOf({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

describe("comboOf", () => {
  it("reconoce Ctrl y Cmd como el mismo modificador", () => {
    expect(key("O", { ctrlKey: true })).toBe("ctrl+o");
    expect(key("o", { metaKey: true })).toBe("ctrl+o");
  });

  it("ignora teclas sin Ctrl para no robarle la escritura al usuario", () => {
    expect(key("o")).toBeNull();
    expect(key("Enter")).toBeNull();
  });

  it("no captura combinaciones con Alt (AltGr en teclados latinos)", () => {
    expect(key("o", { ctrlKey: true, altKey: true })).toBeNull();
  });

  it("incluye Shift y normaliza Enter", () => {
    expect(key("Enter", { ctrlKey: true })).toBe("ctrl+enter");
    expect(key("P", { ctrlKey: true, shiftKey: true })).toBe("ctrl+shift+p");
  });
});
