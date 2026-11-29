import { describe, expect, it } from "vitest";
import { normalizeList, normalizeWorkspace, presetWorkspace } from "./workspace";
import { barsOn } from "./layout";
import { PANELS } from "./docking";

describe("áreas Clip Studio e GoodNotes (0.21)", () => {
  it("existem, têm visual próprio e painéis válidos", () => {
    const csp = presetWorkspace("clipstudio");
    expect(csp.look).toEqual({ theme: "clipstudio", accent: "blue" });
    const panels = [...(csp.dock.areas?.left?.stacks ?? []), ...(csp.dock.areas?.right?.stacks ?? [])].flatMap((s) => s.panels);
    for (const p of ["subtools", "brushsize", "colorwheel", "layerprops", "navigator", "layers"]) expect(panels).toContain(p);
    expect(panels.every((p) => PANELS.some((x) => x.id === p))).toBe(true);
    const gn = presetWorkspace("goodnotes");
    expect(barsOn(gn.toolbar, "top").map((b) => b.items[0])).toEqual(["hand", "penbar"]);
    expect(gn.chrome.menubar).toBe(false);
  });
  it("normaliza o visual e mantém as prontas na lista", () => {
    const w = normalizeWorkspace({ id: "x", name: "Minha", look: { theme: "dark", accent: "teal", lixo: 1 } }, "x")!;
    expect(w.look).toEqual({ theme: "dark", accent: "teal" });
    const ids = normalizeList([]).map((w) => w.id);
    expect(ids).toEqual(expect.arrayContaining(["clipstudio", "goodnotes"]));
  });
});
