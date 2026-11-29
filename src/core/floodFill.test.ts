import { describe, expect, it } from "vitest";
import { bucketFill, dilate, fillRegion, wallsFrom } from "./floodFill";

/** Imagem w×h transparente com um quadrado preto vazado (borda de 1 px) de (2,2) a (7,7), com uma falha opcional. */
function ring(w: number, h: number, gapAt?: [number, number]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 2; y <= 7; y++) for (let x = 2; x <= 7; x++) {
    if (x !== 2 && x !== 7 && y !== 2 && y !== 7) continue;
    if (gapAt && x === gapAt[0] && y === gapAt[1]) continue;
    const p = (y * w + x) * 4;
    d[p + 3] = 255;
  }
  return d;
}

describe("balde de tinta (0.27)", () => {
  it("preenche o miolo do quadrado fechado sem vazar", () => {
    const img = ring(10, 10);
    const r = bucketFill(img, 10, 10, 4, 4, { tolerance: 30, gap: 0, spread: 0 });
    expect(r.count).toBe(16);
    expect(r.leaked).toBe(false);
    expect([r.x0, r.y0, r.x1, r.y1]).toEqual([3, 3, 6, 6]);
  });

  it("falha na linha vaza; fechar falhas segura", () => {
    const img = ring(12, 12, [7, 4]);
    expect(bucketFill(img, 12, 12, 4, 4, { tolerance: 30, gap: 0, spread: 0 }).leaked).toBe(true);
    const closed = bucketFill(img, 12, 12, 4, 4, { tolerance: 30, gap: 1, spread: 0 });
    expect(closed.leaked).toBe(false);
    expect(closed.count).toBeGreaterThan(0);
  });

  it("a tinta cresce por baixo da linha (spread)", () => {
    const img = ring(10, 10);
    const r = bucketFill(img, 10, 10, 4, 4, { tolerance: 30, gap: 0, spread: 1 });
    expect([r.x0, r.y0, r.x1, r.y1]).toEqual([2, 2, 7, 7]);
  });

  it("tocar em cima da parede não preenche; dilatar e paredes por cor", () => {
    const img = ring(10, 10);
    expect(fillRegion(wallsFrom(img, 10, 10, 4, 4, 30), 10, 10, 2, 2).count).toBe(0);
    const m = new Uint8Array(25); m[12] = 1;
    expect(Array.from(dilate(m, 5, 5, 1)).reduce((a, b) => a + b, 0)).toBe(5); // cruz (distância de quarteirão)
    // tolerância alta: cinza claro não é parede para quem toca no branco
    const d = new Uint8ClampedArray(2 * 1 * 4); d.set([255, 255, 255, 255, 230, 230, 230, 255]);
    expect(Array.from(wallsFrom(d, 2, 1, 0, 0, 40))).toEqual([0, 0]);
    expect(Array.from(wallsFrom(d, 2, 1, 0, 0, 10))).toEqual([0, 1]);
  });
});
