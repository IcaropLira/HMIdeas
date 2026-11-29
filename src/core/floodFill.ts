// Balde de tinta (0.27), puro: preenche a área fechada em volta do toque numa imagem RGBA (o desenho rasterizado).
// "Fechar falhas" engrossa as linhas antes de preencher (pequenas aberturas não vazam) e o preenchimento cresce de volta
// por baixo das linhas, para não sobrar fresta branca entre a tinta e o traço.

export interface FillOpts {
  /** Diferença de cor (0–255) que ainda conta como "mesma área". */
  tolerance: number;
  /** Fechar falhas: raio (px da imagem) que as linhas ganham só para achar a área. */
  gap: number;
  /** Quanto a tinta passa por baixo das linhas (px). */
  spread: number;
}
export interface FillResult {
  mask: Uint8Array;
  /** Caixa do preenchimento (px da imagem, inclusiva). */
  x0: number; y0: number; x1: number; y1: number;
  /** A área encosta na borda da imagem: provavelmente aberta. */
  leaked: boolean;
  count: number;
}

/** Cresce uma máscara binária por `r` px (distância de quarteirão, duas varreduras — custo linear em qualquer raio). */
export function dilate(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return m;
  const INF = 1 << 20;
  const d = new Int32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = m[i] ? 0 : INF;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x > 0 && d[i - 1] + 1 < d[i]) d[i] = d[i - 1] + 1;
    if (y > 0 && d[i - w] + 1 < d[i]) d[i] = d[i - w] + 1;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (x < w - 1 && d[i + 1] + 1 < d[i]) d[i] = d[i + 1] + 1;
    if (y < h - 1 && d[i + w] + 1 < d[i]) d[i] = d[i + w] + 1;
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i] <= r ? 1 : 0;
  return out;
}

/** Parede = pixel diferente da cor do ponto tocado (cor + alfa). */
export function wallsFrom(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, sx: number, sy: number, tolerance: number): Uint8Array {
  const s = (sy * w + sx) * 4;
  const r0 = rgba[s], g0 = rgba[s + 1], b0 = rgba[s + 2], a0 = rgba[s + 3];
  const walls = new Uint8Array(w * h);
  const t = Math.max(0, tolerance);
  for (let i = 0, p = 0; i < walls.length; i++, p += 4) {
    const a = rgba[p + 3];
    // compara a cor pré-multiplicada (transparente com qualquer cor = transparente)
    const d = Math.max(Math.abs((rgba[p] * a - r0 * a0) / 255), Math.abs((rgba[p + 1] * a - g0 * a0) / 255), Math.abs((rgba[p + 2] * a - b0 * a0) / 255), Math.abs(a - a0));
    walls[i] = d > t ? 1 : 0;
  }
  return walls;
}

/** Preenche a partir de (sx, sy). `walls` = 1 onde não pode passar. */
export function fillRegion(walls: Uint8Array, w: number, h: number, sx: number, sy: number): FillResult {
  const mask = new Uint8Array(w * h);
  let x0 = sx, y0 = sy, x1 = sx, y1 = sy, leaked = false, count = 0;
  if (sx < 0 || sy < 0 || sx >= w || sy >= h || walls[sy * w + sx]) return { mask, x0, y0, x1, y1, leaked, count };
  const stack: number[] = [sx, sy];
  while (stack.length) {
    const y = stack.pop()!, x0s = stack.pop()!;
    let x = x0s;
    // anda para a esquerda até a parede, depois varre a linha para a direita
    while (x > 0 && !walls[y * w + x - 1] && !mask[y * w + x - 1]) x--;
    let upOpen = false, downOpen = false;
    for (; x < w; x++) {
      const i = y * w + x;
      if (walls[i] || mask[i]) break;
      mask[i] = 1; count++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0 || x === w - 1 || y === 0 || y === h - 1) leaked = true;
      if (y > 0) {
        const u = i - w, free = !walls[u] && !mask[u];
        if (free && !upOpen) { stack.push(x, y - 1); upOpen = true; } else if (!free) upOpen = false;
      }
      if (y < h - 1) {
        const dn = i + w, free = !walls[dn] && !mask[dn];
        if (free && !downOpen) { stack.push(x, y + 1); downOpen = true; } else if (!free) downOpen = false;
      }
    }
  }
  return { mask, x0, y0, x1, y1, leaked, count };
}

/** Balde completo: paredes → fechar falhas → preencher → crescer por baixo das linhas. */
export function bucketFill(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, sx: number, sy: number, o: FillOpts): FillResult {
  let walls = wallsFrom(rgba, w, h, sx, sy, o.tolerance);
  if (o.gap > 0) walls = dilate(walls, w, h, o.gap);
  // tocar numa linha engrossada: procura o vazio mais perto (até o raio) para não "errar" o toque
  let px = sx, py = sy;
  if (walls[py * w + px]) {
    let best = -1;
    for (let r = 1; r <= o.gap + 2 && best < 0; r++)
      for (let dy = -r; dy <= r && best < 0; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = sx + dx, y = sy + dy;
        if (x >= 0 && y >= 0 && x < w && y < h && !walls[y * w + x]) { best = y * w + x; px = x; py = y; break; }
      }
  }
  const res = fillRegion(walls, w, h, px, py);
  if (!res.count) return res;
  const grow = o.gap + o.spread;
  if (grow <= 0) return res;
  const mask = dilate(res.mask, w, h, grow);
  let x0 = w, y0 = h, x1 = -1, y1 = -1, count = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) {
    count++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { mask, x0, y0, x1, y1, leaked: res.leaked, count };
}

// ---------------- degradê ----------------

export interface GradientStop { at: number; color: string }
export type GradientKind = "linear" | "radial";
/** Cores do degradê da cor principal para a secundária (ou transparente). */
export const gradientStops = (a: string, b: string | null): GradientStop[] => [{ at: 0, color: a }, { at: 1, color: b ?? a + "00" }];
