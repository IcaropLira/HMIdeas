import { describe, expect, it } from "vitest";
import { StrokeElement } from "./model";
import { isEffectStroke, isEraseStroke } from "./layers";
import { contentBounds, exportSvg } from "../render/exportSvg";

const stroke = (id: string, dyn: StrokeElement["dyn"]): StrokeElement => ({
  id, type: "stroke", color: "#D02040", width: 8, sens: 0, taper: 0, brush: "pen", opacity: 1, dyn,
  points: [{ x: 0, y: 0, p: 0.5 }, { x: 50, y: 0, p: 0.5 }, { x: 100, y: 0, p: 0.5 }],
});

describe("traço de efeito (desfocar/esfumar)", () => {
  const fx = stroke("fx", { thinning: 0, simThinning: 0, minSize: 0.5, smoothing: 0, round: true, taperStart: 0, gamma: 1, blend: "normal", render: "dab", effect: "blur" });
  it("não é um objeto selecionável (como a borracha)", () => {
    expect(isEffectStroke(fx)).toBe(true);
    expect(isEraseStroke(fx)).toBe(true);
    expect(isEffectStroke(stroke("ink", undefined))).toBe(false);
  });
  it("o SVG mostra o desenho sem o efeito (não vira um traço pintado)", () => {
    const ink = stroke("ink", undefined);
    const box = contentBounds([ink])!;
    const withFx = exportSvg([ink, { ...fx, color: "#00FF00" }], { box, background: "#FFFFFF", scale: 1 });
    const plain = exportSvg([ink], { box, background: "#FFFFFF", scale: 1 });
    expect(withFx).toBe(plain);
    expect(withFx).not.toContain("#00FF00");
  });
});
