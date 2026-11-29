// Balde de tinta e degradê (0.27). O balde fotografa a área visível (o desenho vira SVG → canvas), acha a área fechada em volta
// do toque (`core/floodFill.ts`) e grava a tinta como uma imagem PNG na camada ativa, POR BAIXO dos traços dela. O degradê grava
// uma imagem do tamanho da folha (ou da área visível) — combine com recorte/travar transparência para pintar só dentro do desenho.
import { selectActivePage, useDoc, useTool, useView } from "../core/store";
import { useUI } from "../core/ui";
import { activeLayerId, visibleElements } from "../core/layers";
import { effectiveLayers } from "../core/layerFolders";
import { bucketFill } from "../core/floodFill";
import { hexToRgb, parseHex } from "../core/color";
import { exportSvg } from "../render/exportSvg";
import { newId, type AttachmentElement, type HirakuElement, type Page } from "../core/model";

interface Rect { minX: number; minY: number; maxX: number; maxY: number }

/** Área visível (mundo), presa à folha nas páginas de tamanho fixo. */
function visibleRect(page: Page): Rect {
  const cam = useView.getState().camera;
  const host = document.querySelector(".canvas-host") as HTMLElement | null;
  const w = host?.clientWidth || innerWidth, h = host?.clientHeight || innerHeight;
  let r: Rect = { minX: -cam.x / cam.zoom, minY: -cam.y / cam.zoom, maxX: (w - cam.x) / cam.zoom, maxY: (h - cam.y) / cam.zoom };
  if (page.size) {
    r = { minX: Math.max(r.minX, 0), minY: Math.max(r.minY, 0), maxX: Math.min(r.maxX, page.size.w), maxY: Math.min(r.maxY, page.size.h) };
  }
  return r;
}

async function svgToPixels(svg: string, w: number, h: number): Promise<ImageData> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("svg")); img.src = url; });
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  } finally { URL.revokeObjectURL(url); }
}

/** Põe o elemento na camada ativa, por baixo do que já existe nela (ou por cima, se pedido). */
function placeInLayer(el: AttachmentElement, under: boolean) {
  useDoc.getState().editPage((p) => {
    const layer = activeLayerId(p);
    const lockAlpha = p.layers.find((l) => l.id === layer)?.alphaLock;
    const e: AttachmentElement = { ...el, layerId: layer, ...(lockAlpha ? { alphaLock: true } : {}) };
    if (!under) return { ...p, elements: [...p.elements, e] };
    const first = p.layers[0]?.id;
    const i = p.elements.findIndex((x) => (x.layerId && p.layers.some((l) => l.id === x.layerId) ? x.layerId : first) === layer && x.type !== "frame");
    const elements = [...p.elements];
    elements.splice(i < 0 ? elements.length : i, 0, e);
    return { ...p, elements };
  });
}

let busy = false;
/** Balde no ponto (mundo). */
export async function bucketAt(x: number, y: number) {
  if (busy) return;
  const page = selectActivePage(useDoc.getState());
  const t = useTool.getState();
  const r = visibleRect(page);
  if (x < r.minX || y < r.minY || x > r.maxX || y > r.maxY) return;
  const ww = r.maxX - r.minX, wh = r.maxY - r.minY;
  // resolução: a da tela, até ~4 MP (o balde precisa ver as linhas finas, mas não pode travar)
  const zoom = useView.getState().camera.zoom;
  const k = Math.min(zoom * (devicePixelRatio || 1), Math.sqrt(4_000_000 / Math.max(1, ww * wh)));
  const W = Math.max(1, Math.round(ww * k)), H = Math.max(1, Math.round(wh * k));
  const layers = effectiveLayers(page);
  const layer = activeLayerId(page);
  const refs = new Set(layers.filter((l) => l.reference && l.visible).map((l) => l.id));
  const first = page.layers[0]?.id;
  const lid = (e: HirakuElement) => (e.layerId && page.layers.some((l) => l.id === e.layerId) ? e.layerId : first);
  let els = visibleElements(page).filter((e) => e.type !== "frame");
  if (t.fillSource === "layer") els = els.filter((e) => lid(e) === layer);
  else if (t.fillSource === "reference") {
    if (!refs.size) { useUI.getState().showToast("Nenhuma camada de referência: marque uma no painel Camadas (◎)."); return; }
    els = els.filter((e) => refs.has(lid(e)!));
  }
  busy = true;
  try {
    const svg = exportSvg(els, { box: r, layers, scale: k, background: null });
    const img = await svgToPixels(svg, W, H);
    const sx = Math.min(W - 1, Math.max(0, Math.floor((x - r.minX) * k))), sy = Math.min(H - 1, Math.max(0, Math.floor((y - r.minY) * k)));
    const gap = Math.round(t.fillGap * (devicePixelRatio || 1));
    const res = bucketFill(img.data, W, H, sx, sy, { tolerance: t.fillTolerance, gap, spread: 1 });
    if (!res.count) { useUI.getState().showToast("Nada para preencher aqui."); return; }
    if (res.leaked && !t.fillOpen) {
      useUI.getState().showToast("A área está aberta (vaza para fora da tela). Feche o contorno, aumente \"Fechar falhas\" ou ligue \"Áreas abertas\".");
      return;
    }
    const bw = res.x1 - res.x0 + 1, bh = res.y1 - res.y0 + 1;
    const out = document.createElement("canvas");
    out.width = bw; out.height = bh;
    const ctx = out.getContext("2d")!;
    const id = ctx.createImageData(bw, bh);
    const c = hexToRgb(parseHex(t.color) ?? "#000000");
    const alpha = Math.round(255 * Math.max(0, Math.min(1, t.opacity)));
    for (let yy = 0; yy < bh; yy++) for (let xx = 0; xx < bw; xx++) {
      if (!res.mask[(yy + res.y0) * W + xx + res.x0]) continue;
      const p = (yy * bw + xx) * 4;
      id.data[p] = c.r; id.data[p + 1] = c.g; id.data[p + 2] = c.b; id.data[p + 3] = alpha;
    }
    ctx.putImageData(id, 0, 0);
    const el: AttachmentElement = {
      id: newId(), type: "attachment", kind: "image", name: "Preenchimento",
      x: r.minX + res.x0 / k, y: r.minY + res.y0 / k, w: bw / k, h: bh / k,
      title: "Preenchimento", url: "", mime: "image/png", data: out.toDataURL("image/png"), opacity: 1,
    };
    placeInLayer(el, t.fillUnder);
  } catch {
    useUI.getState().showToast("Não consegui ler o desenho para preencher.");
  } finally { busy = false; }
}

/** Degradê de a até b (mundo): imagem do tamanho da folha/área visível na camada ativa. */
export function gradientFromTo(a: { x: number; y: number }, b: { x: number; y: number }) {
  const page = selectActivePage(useDoc.getState());
  const t = useTool.getState();
  if (Math.hypot(b.x - a.x, b.y - a.y) < 2) return;
  const r = page.size ? { minX: 0, minY: 0, maxX: page.size.w, maxY: page.size.h } : visibleRect(page);
  const ww = r.maxX - r.minX, wh = r.maxY - r.minY;
  // degradê é liso: 1024 px no lado maior bastam (a imagem é esticada)
  const k = Math.min(1, 1024 / Math.max(ww, wh));
  const W = Math.max(2, Math.round(ww * k)), H = Math.max(2, Math.round(wh * k));
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  const ax = (a.x - r.minX) * k, ay = (a.y - r.minY) * k, bx = (b.x - r.minX) * k, by = (b.y - r.minY) * k;
  const g = t.gradientKind === "radial" ? ctx.createRadialGradient(ax, ay, 0, ax, ay, Math.hypot(bx - ax, by - ay)) : ctx.createLinearGradient(ax, ay, bx, by);
  const c1 = t.color, c2 = t.gradientToClear ? transparentOf(t.color) : t.color2;
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.globalAlpha = Math.max(0, Math.min(1, t.opacity));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const el: AttachmentElement = {
    id: newId(), type: "attachment", kind: "image", name: "Degradê",
    x: r.minX, y: r.minY, w: ww, h: wh, title: "Degradê", url: "", mime: "image/png", data: c.toDataURL("image/png"), opacity: 1,
  };
  placeInLayer(el, t.fillUnder);
}

function transparentOf(hex: string): string {
  const c = hexToRgb(parseHex(hex) ?? "#000000");
  return `rgba(${c.r},${c.g},${c.b},0)`;
}
