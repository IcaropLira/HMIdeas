import { describe, expect, it } from "vitest";
import { beginGuide, cleanRulers, makeRuler, rulerHandleAt, symmetryTransforms } from "./rulers";
import { normalizeDoc, createDoc } from "./model";

const P = (x: number, y: number) => ({ x, y, p: 0.5 });
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe("réguas", () => {
  it("linear: só pega o traço que começa perto e o prende na reta", () => {
    const r = makeRuler("r", "line", { x: 0, y: 0 }, { x: 100, y: 0 });
    const far = beginGuide([r], { x: 50, y: 80 }, 20, 5);
    expect(far.constrained).toBe(false);
    const g = beginGuide([r], { x: 50, y: 10 }, 20, 5);
    expect(g.constrained).toBe(true);
    const q = g.apply(P(300, 37));
    close(q.x, 300); close(q.y, 0);
    expect(q.p).toBe(0.5);
  });

  it("paralela: reta pelo começo, na direção da régua", () => {
    const r = makeRuler("r", "parallel", { x: 0, y: 0 }, { x: 10, y: 10 });
    const g = beginGuide([r], { x: 0, y: 100 }, 20, 5);
    const q = g.apply(P(50, 100));
    close(q.x - 0, q.y - 100); // continua a 45°
  });

  it("radial: o traço aponta para o centro", () => {
    const r = makeRuler("r", "radial", { x: 0, y: 0 }, { x: 1, y: 0 });
    const g = beginGuide([r], { x: 100, y: 0 }, 20, 5);
    const q = g.apply(P(150, 40));
    close(q.y, 0); close(q.x, 150);
  });

  it("concêntrica: mantém a distância do centro", () => {
    const r = makeRuler("r", "concentric", { x: 0, y: 0 }, { x: 50, y: 0 });
    const g = beginGuide([r], { x: 80, y: 0 }, 20, 5);
    const q = g.apply(P(0, 300));
    close(Math.hypot(q.x, q.y), 80);
  });

  it("perspectiva: escolhe a direção do movimento entre os pontos de fuga e a vertical", () => {
    const r = makeRuler("r", "perspective", { x: -1000, y: 0 }, { x: 1000, y: 0 }, { points: 2 });
    const g = beginGuide([r], { x: 0, y: 200 }, 20, 5);
    // ainda decidindo: fica no começo
    const q0 = g.apply(P(1, 201));
    close(q0.x, 0); close(q0.y, 200);
    // move quase na vertical → trava na vertical
    g.apply(P(2, 230));
    const q = g.apply(P(20, 300));
    close(q.x, 0); close(q.y, 300);
  });

  it("simetria: espelho simples e caleidoscópio", () => {
    const mirror = makeRuler("s", "symmetry", { x: 0, y: 0 }, { x: 0, y: -100 }, { count: 2 });
    const t = symmetryTransforms(mirror);
    expect(t).toHaveLength(1);
    const m = t[0](P(30, 10));
    close(m.x, -30); close(m.y, 10);
    const six = makeRuler("s", "symmetry", { x: 0, y: 0 }, { x: 100, y: 0 }, { count: 6, mirror: true });
    expect(symmetryTransforms(six)).toHaveLength(11);
    const rot = makeRuler("s", "symmetry", { x: 0, y: 0 }, { x: 100, y: 0 }, { count: 4, mirror: false });
    const r4 = symmetryTransforms(rot);
    expect(r4).toHaveLength(3);
    const q = r4[0](P(10, 0));
    close(q.x, 0); close(q.y, 10);
    // a simetria não prende o traço, só gera cópias
    const g = beginGuide([six], { x: 5, y: 5 }, 20, 5);
    expect(g.constrained).toBe(false);
    expect(g.copies).toHaveLength(11);
  });

  it("régua escondida ou sem encaixe não guia", () => {
    const r = { ...makeRuler("r", "line", { x: 0, y: 0 }, { x: 100, y: 0 }), snap: false };
    expect(beginGuide([r], { x: 10, y: 1 }, 20, 5).constrained).toBe(false);
    const h = { ...makeRuler("r", "line", { x: 0, y: 0 }, { x: 100, y: 0 }), visible: false };
    expect(beginGuide([h], { x: 10, y: 1 }, 20, 5).constrained).toBe(false);
  });

  it("alças e saneamento", () => {
    const r = makeRuler("r", "perspective", { x: 0, y: 0 }, { x: 400, y: 0 }, { points: 3 });
    expect(r.c).toBeTruthy();
    expect(rulerHandleAt(r, { x: 398, y: 2 }, 6)).toBe("b");
    expect(rulerHandleAt(r, r.c!, 6)).toBe("c");
    expect(cleanRulers("x")).toBeUndefined();
    expect(cleanRulers([{ id: "a", kind: "zzz" }])).toBeUndefined();
    const c = cleanRulers([{ id: "a", kind: "symmetry", a: { x: 1, y: 2 }, count: 99 }])!;
    expect(c[0].count).toBe(12);
    expect(c[0].b).toEqual({ x: 101, y: 2 });
    const doc = createDoc();
    const n = normalizeDoc({ ...doc, pages: [{ ...doc.pages[0], rulers: [r, { bad: 1 }] }] });
    expect(n.pages[0].rulers).toHaveLength(1);
    expect(normalizeDoc(doc).pages[0].rulers).toBeUndefined();
  });
});
