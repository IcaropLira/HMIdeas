import { describe, expect, it } from "vitest";
import { CURVE_PRESETS, cleanDynamics, evalCurve, legacySizeParam, pointDynamics, sensorSeries } from "./dynamics";
import { brushDyn, getBrush } from "./brushes";
import { cleanTip, engineDef } from "./engine";
import { buildDualDabs, buildStrokeDabs, cleanPoints } from "./strokeMesh";
import { isBrushPreset } from "./brushPresets";
import { InkPoint } from "./model";

const line = (n: number, p: (i: number) => number, extra: Partial<InkPoint> = {}): InkPoint[] =>
  Array.from({ length: n }, (_, i) => ({ x: i * 2, y: 0, p: p(i), ...extra }));

describe("dinâmicas do pincel (0.30)", () => {
  it("curvas vão de 0 a 1 (as normais) e invertem", () => {
    for (const c of CURVE_PRESETS.filter((c) => c.id !== "custom")) {
      expect(evalCurve({ preset: c.id }, 0)).toBeCloseTo(0, 5);
      expect(evalCurve({ preset: c.id }, 1)).toBeCloseTo(1, 5);
    }
    expect(evalCurve({ preset: "soft" }, 0.5)).toBeGreaterThan(0.5);
    expect(evalCurve({ preset: "firm" }, 0.5)).toBeLessThan(0.5);
    expect(evalCurve({ preset: "linear", invert: true }, 0.2)).toBeCloseTo(0.8);
    // limites de entrada: abaixo de lo = 0, acima de hi = 1
    expect(evalCurve({ preset: "linear", lo: 0.3, hi: 0.7 }, 0.2)).toBe(0);
    expect(evalCurve({ preset: "linear", lo: 0.3, hi: 0.7 }, 0.9)).toBe(1);
    // personalizada passa pelos pontos
    const c = { preset: "custom" as const, pts: [[0, 0.2], [0.5, 0.9], [1, 1]] as [number, number][] };
    expect(evalCurve(c, 0)).toBeCloseTo(0.2);
    expect(evalCurve(c, 0.5)).toBeCloseTo(0.9);
  });

  it("valida o que vem de arquivo", () => {
    expect(cleanDynamics({ size: { sensor: "x", min: 7, curve: { preset: "nope" } }, junk: 1 })).toEqual({ size: { on: true, sensor: "pressure", curve: { preset: "linear" }, min: 1 } });
    expect(cleanDynamics({})).toBeUndefined();
    expect(cleanTip({ shape: "star", flipX: true, spacingPx: 4, shapeX: 1 })).toMatchObject({ shape: "star", flipX: true, spacingPx: 4 });
    expect(cleanTip({ shape: "blob" }).shape).toBeUndefined();
  });

  it("pressão → tamanho; mouse conta como pressão total; inclinação sem dado é neutra", () => {
    const d = { size: { on: true, sensor: "pressure" as const, curve: { preset: "linear" as const }, min: 0.2 } };
    const pen = pointDynamics(d, line(10, (i) => i / 9), 4, 1);
    expect(pen.size![0]).toBeCloseTo(0.2);
    expect(pen.size![9]).toBeCloseTo(1);
    expect(pointDynamics(d, line(10, () => 0.5), 4, 1).size!.every((v) => v === 1)).toBe(true);
    expect(sensorSeries("tilt", line(5, () => 0.7), 4, 1)).toBeNull();
    expect(sensorSeries("tilt", line(5, () => 0.7, { tx: 35, ty: 0 }), 4, 1)![0]).toBeCloseTo(0.5);
  });

  it("inclinação sobrevive à limpeza dos pontos", () => {
    expect(cleanPoints([{ x: 0, y: 0, p: 0.5, tx: 200, ty: -10 }])[0]).toEqual({ x: 0, y: 0, p: 0.5, tx: 90, ty: -10 });
  });

  it("carimbos: tamanho pela pressão, giro aleatório e espaçamento em px", () => {
    const b = getBrush("pen");
    const base = brushDyn({ ...b, render: "dab" }, engineDef("krita").cfg);
    const st = (dyn: object) => ({ color: "#000", width: 10, sens: 1, taper: 0, brush: "pen", opacity: 1, dyn: { ...base, thinning: 0, rampIn: 0, smoothing: 0, ...dyn } });
    const pts = line(60, (i) => (i < 30 ? 0.1 : 1));
    const sized = buildStrokeDabs(pts, st({ dynamics: { size: { on: true, sensor: "pressure", curve: { preset: "linear" }, min: 0 } } }));
    const early = sized.filter((d) => d.x > 10 && d.x < 40), late = sized.filter((d) => d.x > 80 && d.x < 110);
    expect(Math.max(...early.map((d) => d.r))).toBeLessThan(Math.min(...late.map((d) => d.r)));
    const rot = buildStrokeDabs(pts, st({ dynamics: { rotation: { on: true, sensor: "random", curve: { preset: "linear" }, min: 0, amount: 1 } } }));
    expect(new Set(rot.map((d) => d.rot.toFixed(2))).size).toBeGreaterThan(10);
    const px = buildStrokeDabs(line(51, () => 0.5), st({ tip: { ...base.tip!, spacingPx: 10 } }));
    expect(px.length).toBe(11); // 100 px / 10 + o primeiro
  });

  it("converte o afinar antigo em parâmetro de tamanho", () => {
    expect(legacySizeParam(0, 0.3, 1)).toBeUndefined();
    expect(legacySizeParam(0.6, 0.35, 2)).toMatchObject({ sensor: "pressure", curve: { preset: "firm" } });
  });

  it("nível 2: segunda cor pela pressão, pincel duplo, cor do papel e modos de mistura", () => {
    const b = getBrush("pen");
    const base = brushDyn({ ...b, render: "dab" }, engineDef("krita").cfg);
    const st = (dyn: object, tip: object = {}) => ({ color: "#000000", width: 10, sens: 1, taper: 0, brush: "pen", opacity: 1, dyn: { ...base, thinning: 0, rampIn: 0, smoothing: 0, tip: { ...base.tip!, ...tip }, ...dyn } });
    const pts = line(60, (i) => (i < 30 ? 0.05 : 1));
    const mixed = buildStrokeDabs(pts, st({ dynamics: { mix: { on: true, sensor: "pressure", curve: { preset: "linear" }, min: 0, amount: 1 } } }, { color2: "#ff0000" }));
    expect(mixed[2].col! >> 16).toBeLessThan(40); // pressão baixa: quase preto
    expect(mixed[mixed.length - 2].col! >> 16).toBeGreaterThan(220); // pressão alta: vermelho
    expect(buildDualDabs(pts, st({}))).toBeNull();
    const dual = buildDualDabs(pts, st({}, { dual: { size: 0.5, spacing: 0.3, scatter: 1, count: 2, hardness: 1 } }));
    expect(dual!.length).toBeGreaterThan(20);
    // cor do papel: ponto com cor lida puxa a tinta
    const paper = line(30, () => 0.5).map((p, i) => (i === 0 ? { ...p, c: 0x00ff00 } : p));
    const picked = buildStrokeDabs(paper, st({}, { mixCanvas: { amount: 1, persist: 0.9 } }));
    expect((picked[0].col! >> 8) & 255).toBe(255);
    expect(isBrushPreset({ ...b, blend: "overlay" })).toBe(true);
    expect(isBrushPreset({ ...b, blend: "bogus" })).toBe(false);
  });
});
