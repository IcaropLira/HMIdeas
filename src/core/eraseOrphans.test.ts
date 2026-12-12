import { describe, expect, it } from "vitest";
import { createDoc, HirakuElement, StrokeElement } from "./model";
import { orphanErasers, pruneOrphanErasers } from "./eraseOrphans";

const stroke = (id: string, x: number, erase = false, layerId?: string): StrokeElement => ({
  id, type: "stroke", layerId, points: [{ x, y: 0, p: 0.5 }, { x: x + 20, y: 0, p: 0.5 }], color: "#000", width: 4, sens: 0, taper: 0, brush: "pen", opacity: 1,
  ...(erase ? { dyn: { erase: true } } : {}),
} as unknown as StrokeElement);

describe("traços-borracha órfãos", () => {
  it("só fica o que tem algo embaixo, na mesma camada", () => {
    const p = createDoc().pages[0];
    const L = p.layers[0].id;
    const page = { ...p, layers: [...p.layers, { ...p.layers[0], id: "B" }], elements: [
      stroke("ink", 0, false, L),
      stroke("e1", 5, true, L),          // em cima da tinta: vale
      stroke("e2", 500, true, L),        // longe: órfão
      stroke("e3", 5, true, "B"),        // outra camada: órfão
      stroke("e0", 5, true, L),
    ] as HirakuElement[] };
    page.elements = [page.elements[4], ...page.elements.slice(0, 4)]; // e0 antes da tinta: órfão
    expect([...orphanErasers(page)].sort()).toEqual(["e0", "e2", "e3"]);
    expect(pruneOrphanErasers(page).elements.map((e) => e.id)).toEqual(["ink", "e1"]);
    const clean = { ...page, elements: [page.elements[1], page.elements[2]] };
    expect(pruneOrphanErasers(clean)).toBe(clean);
  });
});
