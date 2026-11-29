// Deformar (0.25): perspectiva, distorção, malha e liquify sobre o desenho VETORIAL. Puro.
// Traços e linhas têm os pontos levados pelo mapa (com mais pontos onde o trecho é longo, para curvar de verdade);
// formas, textos, imagens e blocos (caixas) acompanham pelo canto: a caixa nova é a dos 4 cantos levados.
import type { HirakuElement, InkPoint } from "./model";

export interface P { x: number; y: number }
export interface Box { x: number; y: number; w: number; h: number }
export type MapFn = (p: P) => P;

// ---------------- mapas ----------------

/** Homografia que leva o retângulo `box` ao quadrilátero `q` (TL, TR, BR, BL) — "Perspectiva". */
export function perspectiveMap(box: Box, q: [P, P, P, P]): MapFn {
  // homografia do quadrado unitário → quadrilátero (Heckbert)
  const [p0, p1, p2, p3] = q;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  let a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number;
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    a = p1.x - p0.x; b = p3.x - p0.x; c = p0.x; d = p1.y - p0.y; e = p3.y - p0.y; f = p0.y; g = 0; h = 0;
  } else {
    const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
    const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
    a = p1.x - p0.x + g * p1.x; b = p3.x - p0.x + h * p3.x; c = p0.x;
    d = p1.y - p0.y + g * p1.y; e = p3.y - p0.y + h * p3.y; f = p0.y;
  }
  const w = box.w || 1, hh = box.h || 1;
  return (p) => {
    const u = (p.x - box.x) / w, v = (p.y - box.y) / hh;
    const z = g * u + h * v + 1 || 1e-9;
    return { x: (a * u + b * v + c) / z, y: (d * u + e * v + f) / z };
  };
}

/** Interpolação bilinear do retângulo para o quadrilátero — "Distorcer" (linhas retas podem curvar). */
export function bilinearMap(box: Box, q: [P, P, P, P]): MapFn {
  const [p0, p1, p2, p3] = q;
  const w = box.w || 1, h = box.h || 1;
  return (p) => {
    const u = (p.x - box.x) / w, v = (p.y - box.y) / h;
    const tx = p0.x + (p1.x - p0.x) * u, ty = p0.y + (p1.y - p0.y) * u;
    const bx = p3.x + (p2.x - p3.x) * u, by = p3.y + (p2.y - p3.y) * u;
    return { x: tx + (bx - tx) * v, y: ty + (by - ty) * v };
  };
}

/** Grade de (cols+1)×(rows+1) pontos sobre a caixa, linha por linha. */
export function meshGrid(box: Box, cols: number, rows: number): P[] {
  const out: P[] = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) out.push({ x: box.x + (box.w * c) / cols, y: box.y + (box.h * r) / rows });
  return out;
}

/** "Malha": cada célula da grade é uma distorção bilinear própria (pontos fora da caixa usam a célula da borda). */
export function meshMap(box: Box, cols: number, rows: number, pts: P[]): MapFn {
  const w = box.w || 1, h = box.h || 1;
  const at = (c: number, r: number) => pts[r * (cols + 1) + c];
  return (p) => {
    const fu = ((p.x - box.x) / w) * cols, fv = ((p.y - box.y) / h) * rows;
    const c = Math.max(0, Math.min(cols - 1, Math.floor(fu))), r = Math.max(0, Math.min(rows - 1, Math.floor(fv)));
    const u = fu - c, v = fv - r;
    const p0 = at(c, r), p1 = at(c + 1, r), p2 = at(c + 1, r + 1), p3 = at(c, r + 1);
    const tx = p0.x + (p1.x - p0.x) * u, ty = p0.y + (p1.y - p0.y) * u;
    const bx = p3.x + (p2.x - p3.x) * u, by = p3.y + (p2.y - p3.y) * u;
    return { x: tx + (bx - tx) * v, y: ty + (by - ty) * v };
  };
}

// ---------------- aplicar ----------------

/** Põe pontos a mais onde o trecho passa de `max` (o mapa curva o trecho em vez de só mover as pontas). */
export function densify<T extends P>(pts: T[], max: number): T[] {
  if (pts.length < 2 || !(max > 0)) return pts;
  const out: T[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const n = Math.min(64, Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / max));
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      out.push({ ...b, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ...("p" in a && "p" in b ? { p: (a as unknown as InkPoint).p + ((b as unknown as InkPoint).p - (a as unknown as InkPoint).p) * t } : {}) });
    }
    out.push(b);
  }
  return out;
}

type Boxy = { x: number; y: number; w: number; h: number };
const isBoxy = (e: object): e is Boxy => ["x", "y", "w", "h"].every((k) => typeof (e as Record<string, unknown>)[k] === "number");

/** Elemento levado pelo mapa. `seg` = tamanho máximo de trecho antes de mapear (mundo). */
export function warpElement(el: HirakuElement, map: MapFn, seg: number): HirakuElement {
  if (el.type === "stroke") {
    const pts = densify(el.points, seg).map((q) => ({ ...q, ...map(q) }));
    return { ...el, points: pts };
  }
  if ("points" in el && Array.isArray((el as { points?: unknown }).points)) {
    const L = el as Extract<HirakuElement, { points: P[] }>;
    // linhas retas continuam com os mesmos vértices (só curvas ganham pontos), setas soltam as ligações
    const pts = (L as { curved?: boolean }).curved ? densify(L.points, seg) : L.points;
    return { ...L, points: pts.map(map), ...("startBinding" in L ? { startBinding: null, endBinding: null } : {}) } as HirakuElement;
  }
  if (isBoxy(el)) {
    const b = el as unknown as Boxy;
    const cs = [map({ x: b.x, y: b.y }), map({ x: b.x + b.w, y: b.y }), map({ x: b.x + b.w, y: b.y + b.h }), map({ x: b.x, y: b.y + b.h })];
    const x0 = Math.min(...cs.map((c) => c.x)), x1 = Math.max(...cs.map((c) => c.x));
    const y0 = Math.min(...cs.map((c) => c.y)), y1 = Math.max(...cs.map((c) => c.y));
    return { ...el, x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) } as HirakuElement;
  }
  if (typeof (el as { x?: unknown }).x === "number" && typeof (el as { y?: unknown }).y === "number") {
    const q = map({ x: (el as unknown as P).x, y: (el as unknown as P).y });
    return { ...el, x: q.x, y: q.y } as HirakuElement;
  }
  return el;
}

// ---------------- liquify ----------------

export type LiquifyMode = "push" | "bloat" | "pinch" | "twirl" | "untwirl" | "smooth";
export const LIQUIFY_MODES: { id: LiquifyMode; label: string }[] = [
  { id: "push", label: "Empurrar" }, { id: "bloat", label: "Inflar" }, { id: "pinch", label: "Contrair" },
  { id: "twirl", label: "Girar ↻" }, { id: "untwirl", label: "Girar ↺" }, { id: "smooth", label: "Alisar" },
];

/** Peso suave (1 no centro, 0 na borda). */
const fall = (d: number, r: number) => (d >= r ? 0 : (1 - (d / r) ** 2) ** 2);

/**
 * Um passo do pincel de liquify sobre uma lista de pontos. `delta` = quanto o pincel andou (push), `k` = força (0..1).
 * Devolve a mesma lista se nada estava no raio (para o chamador saber que não mudou).
 */
export function liquifyPoints<T extends P>(pts: T[], c: P, r: number, mode: LiquifyMode, k: number, delta: P = { x: 0, y: 0 }): T[] {
  let touched = false;
  const out = pts.map((q, i) => {
    const dx = q.x - c.x, dy = q.y - c.y, d = Math.hypot(dx, dy);
    const w = fall(d, r) * k;
    if (w <= 0) return q;
    touched = true;
    switch (mode) {
      case "push": return { ...q, x: q.x + delta.x * w, y: q.y + delta.y * w };
      case "bloat": case "pinch": {
        const s = (mode === "bloat" ? 1 : -1) * w * 0.12;
        return { ...q, x: q.x + dx * s, y: q.y + dy * s };
      }
      case "twirl": case "untwirl": {
        const a = (mode === "twirl" ? 1 : -1) * w * 0.18, cs = Math.cos(a), sn = Math.sin(a);
        return { ...q, x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs };
      }
      case "smooth": {
        const a = pts[i - 1] ?? q, b = pts[i + 1] ?? q;
        const t = w * 0.5;
        return { ...q, x: q.x + ((a.x + b.x) / 2 - q.x) * t, y: q.y + ((a.y + b.y) / 2 - q.y) * t };
      }
    }
    return q;
  });
  return touched ? out : pts;
}

/** Liquify num elemento (traços e linhas; o resto fica igual). Densifica só perto do pincel. */
export function liquifyElement(el: HirakuElement, c: P, r: number, mode: LiquifyMode, k: number, delta?: P): HirakuElement {
  if (!("points" in el) || !Array.isArray((el as { points?: unknown }).points)) return el;
  const pts = (el as { points: P[] }).points;
  // fora do alcance (caixa dos pontos): nada a fazer
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
  if (c.x + r < x0 || c.x - r > x1 || c.y + r < y0 || c.y - r > y1) return el;
  const dense = densify(pts, r / 5);
  const next = liquifyPoints(dense, c, r, mode, k, delta);
  if (next === dense) return el;
  return { ...el, points: next, ...("startBinding" in el ? { startBinding: null, endBinding: null } : {}) } as HirakuElement;
}

/** Caixa (mundo) de uma lista de elementos, pelo que o mapa enxerga. */
export function warpBox(els: HirakuElement[]): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  for (const e of els) {
    if ("points" in e && Array.isArray((e as { points?: unknown }).points)) for (const q of (e as { points: P[] }).points) add(q.x, q.y);
    else if (isBoxy(e)) { const b = e as unknown as Boxy; add(b.x, b.y); add(b.x + b.w, b.y + b.h); }
    else if (typeof (e as { x?: unknown }).x === "number") add((e as unknown as P).x, (e as unknown as P).y);
  }
  if (!Number.isFinite(x0)) return null;
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  return { x: x0, y: y0, w, h };
}
