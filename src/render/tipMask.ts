// Máscara branca + alfa a partir das imagens de ponta/textura (0.20). Só canvas 2D: sem Pixi, usável nas prévias.
import { getAsset } from "../core/assets";
import { genTextureImage, isGenTexture } from "./tipShapes";

export type Kind = "tip" | "texture";

/** Converte a imagem em máscara branca: ponta = escuro pinta (alfa × (1 − luminância), normalizado); textura = alfa de quanto apagar (claro apaga). */
export function toMask(img: HTMLImageElement | ImageBitmap | HTMLCanvasElement, kind: Kind, invert = false): HTMLCanvasElement {
  const w = Math.max(1, img.width), h = Math.max(1, img.height);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const p = data.data;
  const vals = new Float32Array(w * h);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0, j = 0; i < p.length; i += 4, j++) {
    const lum = (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]) / 255;
    const a = p[i + 3] / 255;
    const v = kind === "tip" ? a * (1 - lum) : lum * a + (1 - a);
    vals[j] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo > 1e-3 ? hi - lo : 1;
  for (let i = 0, j = 0; i < p.length; i += 4, j++) {
    // ponta: normaliza para o ponto mais denso valer 1; textura: quanto TIRAR de tinta (claro = tira até 85%)
    const n = (vals[j] - lo) / span;
    const v = kind === "tip" ? vals[j] / (hi > 1e-3 ? hi : 1) : 0.85 * (invert ? 1 - n : n);
    p[i] = p[i + 1] = p[i + 2] = 255;
    p[i + 3] = Math.round(Math.max(0, Math.min(1, v)) * 255);
  }
  g.putImageData(data, 0, 0);
  return c;
}

const maskUrls = new Map<string, Promise<string | null>>();
/** Máscara branca + alfa como data URL (pré-visualizações em SVG dos pincéis). */
export function maskDataUrl(id: string, kind: Kind, invert = false): Promise<string | null> {
  const key = `${kind}|${id}|${invert ? 1 : 0}`;
  let p = maskUrls.get(key);
  if (!p && isGenTexture(id)) {
    const g = genTextureImage(id);
    p = Promise.resolve(g ? toMask(g, kind, invert).toDataURL("image/png") : null);
    maskUrls.set(key, p);
  }
  if (!p) {
    p = new Promise((res) => {
      const url = getAsset(id);
      if (!url) { res(null); return; }
      const img = new Image();
      img.onload = () => { try { res(toMask(img, kind, invert).toDataURL("image/png")); } catch { res(null); } };
      img.onerror = () => res(null);
      img.src = url;
    });
    p.then((v) => { if (!v) maskUrls.delete(key); });
    maskUrls.set(key, p);
  }
  return p;
}

const maskCanvases = new Map<string, Promise<HTMLCanvasElement | null>>();
/** Máscara como canvas (prévias em canvas 2D do estúdio do pincel). */
export function maskCanvas(id: string, kind: Kind, invert = false): Promise<HTMLCanvasElement | null> {
  const key = `${kind}|${id}|${invert ? 1 : 0}`;
  let p = maskCanvases.get(key);
  if (!p) {
    p = maskDataUrl(id, kind, invert).then((u) => new Promise<HTMLCanvasElement | null>((res) => {
      if (!u) { res(null); return; }
      const img = new Image();
      img.onload = () => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; c.getContext("2d")!.drawImage(img, 0, 0); res(c); };
      img.onerror = () => res(null);
      img.src = u;
    }));
    p.then((v) => { if (!v) maskCanvases.delete(key); });
    maskCanvases.set(key, p);
  }
  return p;
}
