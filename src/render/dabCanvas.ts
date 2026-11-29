// Traço em canvas 2D (0.30): prévia e área de teste do estúdio do pincel. Usa os MESMOS carimbos/malha do traço de
// verdade (core/strokeMesh.ts), então a prévia mostra forma, dinâmicas, fluxo × opacidade, textura e mistura.
import { InkStyle, buildDualDabs, buildStrokeDabs, buildStrokeMesh, dynOf, meshToSvgPath } from "../core/strokeMesh";
import { InkPoint } from "../core/model";

export interface CanvasRes {
  /** Máscara branca + alfa da ponta (forma gerada ou imagem). */
  tip: HTMLCanvasElement;
  /** Máscara da textura (alfa = quanto tirar), se houver. */
  texture?: HTMLCanvasElement | null;
  /** Ponta do pincel duplo. */
  dual?: HTMLCanvasElement | null;
}

const tinted = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();
function tint(src: HTMLCanvasElement, color: string): HTMLCanvasElement {
  let m = tinted.get(src);
  if (!m) { m = new Map(); tinted.set(src, m); }
  let c = m.get(color);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = src.width; c.height = src.height;
  const g = c.getContext("2d")!;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  if (m.size > 160) m.clear();
  m.set(color, c);
  return c;
}

let scratch: HTMLCanvasElement | null = null;
let dualScratch: HTMLCanvasElement | null = null;

/** Desenha um traço em `ctx` (coordenadas do ctx = coordenadas dos pontos). */
export function drawStrokeCanvas(ctx: CanvasRenderingContext2D, points: InkPoint[], st: InkStyle, res: CanvasRes) {
  const dyn = dynOf(st);
  const W = ctx.canvas.width, H = ctx.canvas.height;
  scratch ??= document.createElement("canvas");
  if (scratch.width !== W || scratch.height !== H) { scratch.width = W; scratch.height = H; }
  const g = scratch.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.setTransform(ctx.getTransform());
  const ceil = dyn.render === "dab" && !!dyn.dynamics && dyn.blend === "normal";
  let groupAlpha = 1;
  if (dyn.render === "dab") {
    const dabs = buildStrokeDabs(points, st);
    const img0 = tint(res.tip, st.color);
    const side = Math.max(img0.width, img0.height), iw = img0.width / side, ih = img0.height / side;
    // cor por carimbo (variação, segunda cor, papel): quantizada para o cache de pontas tingidas não explodir
    const q = (c: number) => { const k = (v: number) => Math.min(255, Math.round(v / 12) * 12); return `rgb(${k((c >> 16) & 255)},${k((c >> 8) & 255)},${k(c & 255)})`; };
    const round = dyn.tip?.roundness ?? 1;
    for (const d of dabs) {
      const s = 2 * d.r;
      g.save();
      g.translate(d.x, d.y);
      g.rotate(d.rot);
      g.scale(d.fx ? -s : s, s * (d.ro ?? round) * (d.fy ? -1 : 1));
      g.globalAlpha = Math.max(0, Math.min(1, ceil ? d.a : d.a * st.opacity));
      g.drawImage(d.col !== undefined ? tint(res.tip, q(d.col)) : img0, -iw / 2, -ih / 2, iw, ih);
      g.restore();
    }
    if (ceil) groupAlpha = st.opacity;
    // pincel duplo: os carimbos da segunda ponta recortam o traço (destination-in)
    const dual = res.dual ? buildDualDabs(points, st) : null;
    if (dual && res.dual) {
      dualScratch ??= document.createElement("canvas");
      if (dualScratch.width !== W || dualScratch.height !== H) { dualScratch.width = W; dualScratch.height = H; }
      const h = dualScratch.getContext("2d")!;
      h.setTransform(1, 0, 0, 1, 0, 0);
      h.clearRect(0, 0, W, H);
      h.setTransform(ctx.getTransform());
      const ds = Math.max(res.dual.width, res.dual.height), dw = res.dual.width / ds, dh = res.dual.height / ds;
      for (const d of dual) {
        h.save(); h.translate(d.x, d.y); h.rotate(d.rot); h.scale(2 * d.r, 2 * d.r);
        h.drawImage(res.dual, -dw / 2, -dh / 2, dw, dh);
        h.restore();
      }
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "destination-in";
      g.drawImage(dualScratch, 0, 0);
      g.restore();
    }
  } else {
    const m = buildStrokeMesh(points, st);
    if (m) {
      g.fillStyle = st.color;
      g.fill(new Path2D(meshToSvgPath(m, 0, 0, 2)));
      groupAlpha = st.opacity;
    }
  }
  const t = dyn.texture;
  if (t && res.texture) {
    const pat = g.createPattern(res.texture, "repeat");
    if (pat) {
      pat.setTransform(new DOMMatrix().rotateSelf(t.rotation ?? 0).scaleSelf(t.scale, t.scale));
      g.globalCompositeOperation = "destination-out";
      g.globalAlpha = Math.max(0, Math.min(1, t.density));
      g.fillStyle = pat;
      const inv = g.getTransform().inverse();
      // cobre o canvas inteiro em coordenadas do traço
      const a = inv.transformPoint(new DOMPoint(0, 0)), b = inv.transformPoint(new DOMPoint(W, H));
      g.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
    }
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = groupAlpha;
  ctx.globalCompositeOperation = canvasBlend(dyn.blend);
  ctx.drawImage(scratch, 0, 0);
  ctx.restore();
}

const CANVAS_OPS = new Set(["multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"]);
/** Modo do pincel → operação do canvas 2D (os que o canvas não tem caem no normal). */
function canvasBlend(b: string): GlobalCompositeOperation {
  if (b === "add") return "lighter";
  return (CANVAS_OPS.has(b) ? b : "source-over") as GlobalCompositeOperation;
}
