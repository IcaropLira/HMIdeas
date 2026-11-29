import { beforeAll, describe, expect, it } from "vitest";
import { PACK_BRUSHES, PACK_FOLDERS, PACK_SEED, initBrushPack, isPackBrush } from "./brushPack";
import { brushDyn, brushUse, getBrush, isNativeBrush, listBrushes } from "./brushes";
import { isBrushPreset } from "./brushPresets";
import { cleanDynamics } from "./dynamics";
import { DEFAULT_ENGINE, DEFAULT_TIP, TIP_SHAPES, cleanTip, engineDef } from "./engine";
import { activeBrushId, pickBrush, useTool } from "./store";
import { buildStrokeDabs, buildStrokeMesh } from "./strokeMesh";

beforeAll(() => initBrushPack());

const wave = Array.from({ length: 40 }, (_, i) => ({ x: i * 6, y: 50 + Math.sin(i / 5) * 12, p: 0.2 + 0.7 * Math.sin((Math.PI * i) / 39) }));

describe("pack de pincéis (0.32)", () => {
  it("36 pincéis em 5 pastas, ids únicos, todos registrados como nativos", () => {
    expect(PACK_BRUSHES).toHaveLength(36);
    expect(new Set(PACK_BRUSHES.map((b) => b.id)).size).toBe(36);
    expect(PACK_FOLDERS.map((f) => f.name)).toEqual(["Básicos", "Tradicional", "Mistura", "Materiais", "Acabamento"]);
    expect(PACK_SEED.map((f) => f.brushes.length)).toEqual([6, 7, 4, 10, 9]);
    expect(PACK_SEED.flatMap((f) => f.brushes).sort()).toEqual(PACK_BRUSHES.map((b) => b.id).sort());
    for (const b of PACK_BRUSHES) {
      expect(getBrush(b.id).id).toBe(b.id);
      expect(isNativeBrush(b.id)).toBe(true);
      expect(isPackBrush(b.id)).toBe(true);
      expect(b.group).toBe(PACK_FOLDERS.find((f) => PACK_SEED.find((s) => s.id === f.id)!.brushes.includes(b.id))!.name);
    }
    expect(isPackBrush("pen")).toBe(false);
    // registrar de novo não duplica
    const n = listBrushes().length;
    initBrushPack();
    expect(listBrushes().length).toBe(n);
  });

  it("cada pincel passa na validação de preset (a cópia duplicada é salva e volta igual)", () => {
    for (const b of PACK_BRUSHES) {
      expect(isBrushPreset(b), b.id).toBe(true);
      expect(b.hint.length).toBeLessThanOrEqual(240);
      expect(`${b.label} ${b.hint} ${b.tags}`).not.toMatch(/procreate|clip studio|photoshop/i);
    }
  });

  it("pontas, formas e dinâmicas sobrevivem à limpeza (nada é descartado por engano)", () => {
    for (const b of PACK_BRUSHES) {
      if (b.tip?.shape) {
        expect(TIP_SHAPES.some((s) => s.id === b.tip!.shape), b.id).toBe(true);
        expect(cleanTip(b.tip, DEFAULT_TIP).shape, b.id).toBe(b.tip.shape);
      }
      if (b.tip?.mixCanvas) expect(cleanTip(b.tip, DEFAULT_TIP).mixCanvas, b.id).toEqual(b.tip.mixCanvas);
      if (b.dynamics) expect(cleanDynamics(b.dynamics), b.id).toBeDefined();
    }
  });

  it("todo pincel desenha: carimbos (ou fita, no traço fino) num traço com pressão", () => {
    const cfg = engineDef(DEFAULT_ENGINE).cfg;
    for (const b of PACK_BRUSHES) {
      const dyn = brushDyn(b, cfg);
      const st = { color: "#334455", width: 6 * b.size, sens: 0.6, taper: b.taper ?? 0, brush: b.id, opacity: b.opacity, dyn };
      if (dyn.render === "dab") expect(buildStrokeDabs(wave, st).length, b.id).toBeGreaterThan(5);
      else expect(buildStrokeMesh(wave, st), b.id).not.toBeNull();
    }
    expect(brushDyn(getBrush("pack-traco-fino"), cfg).render).toBe("ribbon");
  });

  it("variação de cor por carimbo na folhagem (tons diferentes)", () => {
    const b = getBrush("pack-folhagem");
    const dabs = buildStrokeDabs(wave, { color: "#3a7a3a", width: 24, sens: 0.6, taper: 0, brush: b.id, opacity: 1, dyn: brushDyn(b, engineDef(DEFAULT_ENGINE).cfg) });
    expect(new Set(dabs.map((d) => d.col)).size).toBeGreaterThan(3);
  });
});

describe("pincéis de outra ferramenta (borrachas, esfumar, misturador)", () => {
  const reset = () => useTool.getState().set({ tool: "pen", brush: "pen", eraserBrush: "paint", eraserMode: "stroke", blurBrush: "airbrush", blurMode: "blur" });

  it("só os quatro do pack têm ferramenta própria", () => {
    expect(PACK_BRUSHES.filter((b) => brushUse(b)).map((b) => [b.id, b.use])).toEqual([
      ["pack-borrar-cor", "smudge"], ["pack-misturador", "blur"], ["pack-borracha-suave", "eraser"], ["pack-borracha-texturizada", "eraser"],
    ]);
    expect(brushUse({ use: "lixo" as never })).toBeUndefined();
  });

  it("borracha do pack: troca para a borracha no modo Pincel, sem mexer no pincel da caneta", () => {
    reset();
    pickBrush("pack-borracha-suave");
    const t = useTool.getState();
    expect(t.tool).toBe("eraser");
    expect(t.eraserMode).toBe("brush");
    expect(t.eraserBrush).toBe("pack-borracha-suave");
    expect(t.brush).toBe("pen");
    expect(activeBrushId(t)).toBe("pack-borracha-suave");
  });

  it("borrar cor e misturador: ferramenta Desfocar/Esfumar no modo certo", () => {
    reset();
    pickBrush("pack-borrar-cor");
    expect(useTool.getState()).toMatchObject({ tool: "blur", blurBrush: "pack-borrar-cor", blurMode: "smudge" });
    pickBrush("pack-misturador");
    expect(useTool.getState()).toMatchObject({ tool: "blur", blurBrush: "pack-misturador", blurMode: "blur" });
  });

  it("depois de um pincel desses, um pincel comum volta para a caneta", () => {
    reset();
    pickBrush("pack-borracha-texturizada");
    pickBrush("pack-giz");
    expect(useTool.getState()).toMatchObject({ tool: "pen", brush: "pack-giz", eraserBrush: "pack-borracha-texturizada" });
    pickBrush("pack-borrar-cor");
    pickBrush("pack-oleo");
    expect(useTool.getState()).toMatchObject({ tool: "pen", brush: "pack-oleo" });
  });

  it("borracha escolhida pela ferramenta continua usando qualquer pincel como ponta", () => {
    reset();
    useTool.getState().setTool("eraser");
    pickBrush("pack-giz");
    expect(useTool.getState()).toMatchObject({ tool: "eraser", eraserBrush: "pack-giz", eraserMode: "brush", brush: "pen" });
  });
});
