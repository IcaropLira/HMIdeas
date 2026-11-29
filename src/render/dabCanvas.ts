// Traço em canvas 2D (0.30): prévia e área de teste do estúdio do pincel. Usa os MESMOS carimbos/malha do traço de
// verdade (core/strokeMesh.ts), então a prévia mostra forma, dinâmicas, fluxo × opacidade, textura e mistura.
import { InkStyle, buildStrokeDabs, buildStrokeMesh, dynOf, meshToSvgPath } from "../core/strokeMesh";
import { InkPoint } from "../core/model";

export interface CanvasRes {
  /** Máscara branca + alfa da ponta (forma gerada ou imagem). */
  tip: HTMLCanvasElement;
  /** Máscara da textura (alfa = quanto tirar), se houver. */
  texture?: HTMLCanvasElement | null;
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
  if (m.size > 16) m.clear();
  m.set(color, c);
  return c;
}

let scratch: HTMLCanvasElement | null = null;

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
    const img = tint(res.tip, st.color);
    const side = Math.max(img.width, img.height), iw = img.width / side, ih = img.height / side;
    const round = dyn.tip?.roundness ?? 1;
    for (const d of dabs) {
      const s = 2 * d.r;
      g.save();
      g.translate(d.x, d.y);
      g.rotate(d.rot);
      g.scale(d.fx ? -s : s, s * (d.ro ?? round) * (d.fy ? -1 : 1));
      g.globalAlpha = Math.max(0, Math.min(1, ceil ? d.a : d.a * st.opacity));
      g.drawImage(img, -iw / 2, -ih / 2, iw, ih);
      g.restore();
    }
    if (ceil) groupAlpha = st.opacity;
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
  ctx.globalCompositeOperation = dyn.blend === "multiply" ? "multiply" : "source-over";
  ctx.drawImage(scratch, 0, 0);
  ctx.restore();
}
