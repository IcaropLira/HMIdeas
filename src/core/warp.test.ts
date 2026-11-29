import { describe, expect, it } from "vitest";
import { bilinearMap, densify, liquifyElement, liquifyPoints, meshGrid, meshMap, perspectiveMap, warpBox, warpElement } from "./warp";
import type { HirakuElement } from "./model";

const box = { x: 0, y: 0, w: 100, h: 100 };
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => { expect(a.x).toBeCloseTo(b.x, 5); expect(a.y).toBeCloseTo(b.y, 5); };

describe("deformar (0.25)", () => {
  it("perspectiva leva os cantos aos cantos e mantém retas retas", () => {
    const q: [any, any, any, any] = [{ x: 10, y: 0 }, { x: 90, y: 0 }, { x: 120, y: 100 }, { x: -20, y: 100 }];
    const m = perspectiveMap(box, q);
    close(m({ x: 0, y: 0 }), q[0]); close(m({ x: 100, y: 0 }), q[1]); close(m({ x: 100, y: 100 }), q[2]); close(m({ x: 0, y: 100 }), q[3]);
    // três pontos colineares continuam colineares
    const a = m({ x: 0, y: 30 }), b = m({ x: 50, y: 30 }), c = m({ x: 100, y: 30 });
    expect((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)).toBeCloseTo(0, 4);
    // sem mudança = identidade
    close(perspectiveMap(box, [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }])({ x: 37, y: 61 }), { x: 37, y: 61 });
  });

  it("distorcer e malha", () => {
    const m = bilinearMap(box, [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }]);
    close(m({ x: 50, y: 50 }), { x: 100, y: 50 });
    const g = meshGrid(box, 2, 2);
    expect(g).toHaveLength(9);
    close(meshMap(box, 2, 2, g)({ x: 30, y: 70 }), { x: 30, y: 70 });
    const moved = g.map((p, i) => (i === 4 ? { x: 60, y: 50 } : p)); // centro para a direita
    expect(meshMap(box, 2, 2, moved)({ x: 50, y: 50 }).x).toBeCloseTo(60, 5);
  });

  it("densify põe pontos nos trechos longos (com pressão)", () => {
    const d = densify([{ x: 0, y: 0, p: 0 }, { x: 100, y: 0, p: 1 }], 10);
    expect(d.length).toBeGreaterThan(9);
    expect(d[5].p).toBeGreaterThan(0);
    expect(d[d.length - 1]).toEqual({ x: 100, y: 0, p: 1 });
  });

  it("elementos: traço curva, caixa acompanha pelos cantos, seta solta as ligações", () => {
    const s = { id: "s", type: "stroke", points: [{ x: 0, y: 50, p: 0.5 }, { x: 100, y: 50, p: 0.5 }], color: "#000", width: 2 } as unknown as HirakuElement;
    const map = (p: { x: number; y: number }) => ({ x: p.x, y: p.y + Math.sin((p.x / 100) * Math.PI) * 20 });
    const w = warpElement(s, map, 10) as Extract<HirakuElement, { type: "stroke" }>;
    expect(Math.max(...w.points.map((p) => p.y))).toBeGreaterThan(65);
    const r = { id: "r", type: "rect", x: 0, y: 0, w: 10, h: 10, angle: 0 } as unknown as HirakuElement;
    expect(warpElement(r, (p) => ({ x: p.x * 2, y: p.y }), 10)).toMatchObject({ x: 0, w: 20, h: 10 });
    const a = { id: "a", type: "arrow", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], curved: false, startBinding: { elementId: "r" }, endBinding: null } as unknown as HirakuElement;
    expect(warpElement(a, (p) => p, 1)).toMatchObject({ startBinding: null });
    expect(warpBox([s, r])).toEqual({ x: 0, y: 0, w: 100, h: 50 });
  });

  it("liquify: empurra perto do pincel, nada longe", () => {
    const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    expect(liquifyPoints(pts, { x: 500, y: 500 }, 20, "push", 1, { x: 5, y: 0 })).toBe(pts);
    const out = liquifyPoints([{ x: 50, y: 0 }], { x: 50, y: 0 }, 20, "push", 1, { x: 0, y: 10 });
    expect(out[0].y).toBeCloseTo(10, 5);
    const bl = liquifyPoints([{ x: 60, y: 0 }], { x: 50, y: 0 }, 20, "bloat", 1);
    expect(bl[0].x).toBeGreaterThan(60);
    const pn = liquifyPoints([{ x: 60, y: 0 }], { x: 50, y: 0 }, 20, "pinch", 1);
    expect(pn[0].x).toBeLessThan(60);
    const s = { id: "s", type: "stroke", points: [{ x: 0, y: 0, p: 0.5 }, { x: 100, y: 0, p: 0.5 }] } as unknown as HirakuElement;
    expect(liquifyElement(s, { x: 500, y: 500 }, 20, "push", 1, { x: 1, y: 1 })).toBe(s);
    const moved = liquifyElement(s, { x: 50, y: 0 }, 20, "push", 1, { x: 0, y: 10 }) as Extract<HirakuElement, { type: "stroke" }>;
    expect(moved.points.length).toBeGreaterThan(2);
    expect(Math.max(...moved.points.map((p) => p.y))).toBeGreaterThan(5);
  });
});
