// Pontas e texturas geradas (0.30): forma da ponta (redonda, quadrada, triângulo, estrela, losango, linha) com a
// dureza da borda, o CONTORNO de qualquer ponta (cursor do pincel) e texturas de papel prontas ("gen:*").
// Só canvas 2D: serve ao Pixi (Texture.from) e às prévias do estúdio do pincel.
import type { TipShape } from "../core/engine";

export const TIP_PX = 128;
const canvasCache = new Map<string, HTMLCanvasElement>();

/** Pseudoaleatório fixo (as pontas geradas saem sempre iguais). */
function seeded(n: number) { let x = n >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }

/** Preenche a forma (as de várias partes, como cerdas e respingo, pintam cada parte). */
function fillShape(g: CanvasRenderingContext2D, shape: TipShape, c: number, r: number) {
  const rnd = seeded(shape.length * 7919);
  if (shape === "bristles") {
    // fileira de cerdas: pontos de tamanhos e alturas variados ao longo do eixo x (gire com o traço para "pentear")
    for (let i = 0; i < 16; i++) {
      const x = c - r * 0.92 + (i / 15) * r * 1.84 + (rnd() - 0.5) * r * 0.05;
      const y = c + (rnd() - 0.5) * r * 0.5;
      g.beginPath(); g.ellipse(x, y, r * (0.05 + rnd() * 0.05), r * (0.12 + rnd() * 0.2), 0, 0, Math.PI * 2); g.fill();
    }
    return;
  }
  if (shape === "rake") {
    // 0.32: seis dentes bem separados ao longo de x (com o traço girando, viram seis linhas paralelas)
    for (let i = 0; i < 6; i++) {
      const x = c - r * 0.85 + (i / 5) * r * 1.7;
      g.beginPath(); g.ellipse(x, c + (rnd() - 0.5) * r * 0.12, r * 0.1, r * 0.16, 0, 0, Math.PI * 2); g.fill();
    }
    return;
  }
  if (shape === "hair") {
    // 0.32: fios finos, espaçados de forma irregular e de força variada (cabelo, pincel seco)
    for (let i = 0; i < 12; i++) {
      const x = c - r * 0.9 + (i / 11) * r * 1.8 + (rnd() - 0.5) * r * 0.08;
      g.globalAlpha = 0.45 + rnd() * 0.55;
      g.beginPath(); g.ellipse(x, c + (rnd() - 0.5) * r * 0.3, r * (0.025 + rnd() * 0.03), r * (0.07 + rnd() * 0.1), 0, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    return;
  }
  if (shape === "dry") {
    // 0.32: cerdas grossas e finas lado a lado, com falhas entre elas (pincel seco: cobre ~70% e deixa riscos)
    let x = c - r * 0.95;
    while (x < c + r * 0.95) {
      const w = r * (0.04 + rnd() * 0.09);
      g.globalAlpha = 0.6 + rnd() * 0.4;
      g.beginPath(); g.ellipse(x + w, c + (rnd() - 0.5) * r * 0.2, w, r * (0.22 + rnd() * 0.14), 0, 0, Math.PI * 2); g.fill();
      x += w * 2 + r * (0.01 + rnd() * 0.07);
    }
    g.globalAlpha = 1;
    return;
  }
  if (shape === "splatter") {
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * 0.85, rr = r * (0.04 + rnd() * rnd() * 0.22);
      g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, rr, 0, Math.PI * 2); g.fill();
    }
    return;
  }
  if (shape === "chalk") {
    // disco com borda roída e furinhos (giz / carvão)
    g.beginPath();
    for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2, k = 0.78 + rnd() * 0.22; const x = c + Math.cos(a) * r * k, y = c + Math.sin(a) * r * k; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath(); g.fill();
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 60; i++) { const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * 0.9; g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, r * (0.02 + rnd() * 0.06), 0, Math.PI * 2); g.fill(); }
    g.globalCompositeOperation = "source-over";
    return;
  }
  shapePath(g, shape, c, r);
  g.fill();
}

function shapePath(g: CanvasRenderingContext2D, shape: TipShape, c: number, r: number) {
  g.beginPath();
  if (shape === "square") g.rect(c - r, c - r, 2 * r, 2 * r);
  else if (shape === "line") g.rect(c - r, c - r * 0.12, 2 * r, r * 0.24);
  else if (shape === "leaf") { g.moveTo(c - r, c); g.quadraticCurveTo(c, c - r * 0.75, c + r, c); g.quadraticCurveTo(c, c + r * 0.75, c - r, c); g.closePath(); }
  else if (shape === "diamond") { g.moveTo(c, c - r); g.lineTo(c + r, c); g.lineTo(c, c + r); g.lineTo(c - r, c); g.closePath(); }
  else if (shape === "triangle") {
    for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; const x = c + Math.cos(a) * r, y = c + 0.15 * r + Math.sin(a) * r; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath();
  } else if (shape === "star") {
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? 0.45 : 1; const x = c + Math.cos(a) * r * k, y = c + 0.05 * r + Math.sin(a) * r * k; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath();
  } else g.arc(c, c, r, 0, Math.PI * 2);
}

/** Ponta branca + alfa (lado TIP_PX) com a forma e a dureza dadas (cache por forma e degrau de 0.1 da dureza). */
export function tipCanvas(shape: TipShape | undefined, hardness: number, wet = 0): HTMLCanvasElement {
  const sh = shape ?? "round";
  const k = Math.round(Math.max(0, Math.min(1, hardness)) * 10);
  const wk = Math.round(Math.max(0, Math.min(1, wet)) * 10);
  const key = `${sh}|${k}|${wk}`;
  let c = canvasCache.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = TIP_PX;
  const g = c.getContext("2d")!;
  const R = TIP_PX / 2, h = k / 10;
  if (sh === "round") {
    const grad = g.createRadialGradient(R, R, 0, R, R, R);
    // dureza 1: borda dura com ~1.5 px de antisserrilhado; dureza 0: cai suave desde o centro (aerógrafo)
    const inner = Math.min(0.985, h * 0.97);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(inner, "rgba(255,255,255,1)");
    if (h < 1) grad.addColorStop(inner + (1 - inner) * 0.5, `rgba(255,255,255,${0.35 + 0.3 * h})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, TIP_PX, TIP_PX);
  } else {
    // borda macia: sombra desfocada da forma (o desenho em si fica fora do canvas). shadowBlur funciona em todo navegador.
    const blur = (1 - h) * R * 0.45;
    const r = R - 1 - blur * 1.1;
    g.fillStyle = "#fff";
    if (blur < 0.5) fillShape(g, sh, R, r);
    else {
      g.shadowColor = "#fff";
      g.shadowBlur = blur;
      g.shadowOffsetX = TIP_PX * 4;
      g.translate(-TIP_PX * 4, 0);
      fillShape(g, sh, R, r);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.shadowColor = "transparent";
      // miolo sólido proporcional à dureza (só nas formas de uma peça)
      if (h > 0.2 && !MULTI.has(sh)) { shapePath(g, sh, R, r * (0.3 + 0.6 * h)); g.fill(); }
    }
  }
  if (wk > 0) wetEdges(c, wk / 10);
  canvasCache.set(key, c);
  return c;
}

const MULTI = new Set<TipShape>(["bristles", "splatter", "chalk", "rake", "hair", "dry"]);

/** Bordas molhadas: o miolo perde tinta e a borda fica (a tinta "corre" para a borda, como aquarela). */
function wetEdges(c: HTMLCanvasElement, wet: number) {
  const S = c.width;
  const blur = document.createElement("canvas");
  blur.width = blur.height = S;
  const b = blur.getContext("2d")!;
  b.shadowColor = "#fff"; b.shadowBlur = S * 0.08; b.shadowOffsetX = S * 4;
  b.drawImage(c, -S * 4, 0);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const src = g.getImageData(0, 0, S, S), bl = b.getImageData(0, 0, S, S).data;
  const p = src.data;
  for (let i = 3; i < p.length; i += 4) {
    const inner = bl[i] / 255; // ~1 no miolo, cai perto da borda
    p[i] = Math.round(p[i] * (1 - wet * 0.8 * inner * inner));
  }
  g.putImageData(src, 0, 0);
}

const contourCache = new WeakMap<HTMLCanvasElement, Float32Array>();
const N = 40;

/**
 * Contorno da ponta (alfa ≥ 0.5) por marching squares numa grade N×N: segmentos soltos (x0, y0, x1, y1) em
 * coordenadas −0.5..0.5 do quadrado da ponta, com o lado MAIOR da imagem valendo 1 (como os carimbos).
 */
export function tipContour(src: HTMLCanvasElement): Float32Array {
  const hit = contourCache.get(src);
  if (hit) return hit;
  const W = src.width, H = src.height, side = Math.max(W, H);
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  // centraliza a imagem num quadrado (o lado maior vale o quadrado inteiro)
  g.drawImage(src, ((side - W) / 2 / side) * N, ((side - H) / 2 / side) * N, (W / side) * N, (H / side) * N);
  const d = g.getImageData(0, 0, N, N).data;
  const v = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : d[(y * N + x) * 4 + 3] / 255);
  const out: number[] = [];
  const T = 0.5;
  const lerpT = (a: number, b: number) => (Math.abs(b - a) < 1e-6 ? 0.5 : (T - a) / (b - a));
  for (let y = -1; y < N; y++) {
    for (let x = -1; x < N; x++) {
      const a = v(x, y), b = v(x + 1, y), cc = v(x + 1, y + 1), dd = v(x, y + 1);
      const idx = (a >= T ? 8 : 0) | (b >= T ? 4 : 0) | (cc >= T ? 2 : 0) | (dd >= T ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      // pontos nas arestas: topo (a-b), direita (b-c), baixo (d-c), esquerda (a-d)
      const top: [number, number] = [x + lerpT(a, b), y], right: [number, number] = [x + 1, y + lerpT(b, cc)];
      const bottom: [number, number] = [x + lerpT(dd, cc), y + 1], left: [number, number] = [x, y + lerpT(a, dd)];
      const seg = (p: [number, number], q: [number, number]) => out.push(p[0], p[1], q[0], q[1]);
      switch (idx) {
        case 1: case 14: seg(left, bottom); break;
        case 2: case 13: seg(bottom, right); break;
        case 3: case 12: seg(left, right); break;
        case 4: case 11: seg(top, right); break;
        case 5: seg(left, top); seg(bottom, right); break;
        case 6: case 9: seg(top, bottom); break;
        case 7: case 8: seg(left, top); break;
        case 10: seg(top, right); seg(left, bottom); break;
      }
    }
  }
  // centro dos pixels → −0.5..0.5
  const f = new Float32Array(out.length);
  for (let i = 0; i < out.length; i++) f[i] = (out[i] + 0.5) / N - 0.5;
  contourCache.set(src, f);
  return f;
}

// ---------- texturas prontas ----------

export const GEN_TEXTURES: { id: string; label: string }[] = [
  { id: "gen:grain", label: "Grão" },
  { id: "gen:paper", label: "Papel" },
  { id: "gen:canvas", label: "Tela" },
  { id: "gen:noise", label: "Ruído" },
  { id: "gen:lines", label: "Hachura" },
];
export const isGenTexture = (id: string) => id.startsWith("gen:");

const genCache = new Map<string, HTMLCanvasElement>();
/** Textura gerada em tons de cinza (claro = mais papel aparecendo), opaca, ladrilhável (256 px). */
export function genTextureImage(id: string): HTMLCanvasElement | null {
  if (!isGenTexture(id) || !GEN_TEXTURES.some((t) => t.id === id)) return null;
  const hit = genCache.get(id);
  if (hit) return hit;
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const img = g.createImageData(S, S);
  const p = img.data;
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  // ruído de valor ladrilhável em várias oitavas
  const grid = (n: number) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const octave = (a: Float32Array, n: number, x: number, y: number) => {
    const fx = (x / S) * n, fy = (y / S) * n;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const at = (i: number, j: number) => a[((j % n) + n) % n * n + (((i % n) + n) % n)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx, bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return top + (bot - top) * sy;
  };
  const g8 = grid(8), g16 = grid(16), g32 = grid(32), g64 = grid(64), g128 = grid(128);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v: number;
      const white = rnd();
      if (id === "gen:grain") v = 0.55 * octave(g128, 128, x, y) + 0.45 * white;
      else if (id === "gen:noise") v = white;
      else if (id === "gen:paper") v = 0.35 * octave(g8, 8, x, y) + 0.3 * octave(g32, 32, x, y) + 0.2 * octave(g64, 64, x, y) + 0.15 * white;
      else if (id === "gen:canvas") {
        const wx = 0.5 + 0.5 * Math.sin((x / S) * Math.PI * 2 * 32), wy = 0.5 + 0.5 * Math.sin((y / S) * Math.PI * 2 * 32);
        const weave = ((Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? wx : wy);
        v = 0.6 * weave + 0.25 * octave(g16, 16, x, y) + 0.15 * white;
      } else {
        const d = ((x + y) % 12) / 12;
        v = 0.75 * (d < 0.35 ? 1 : 0) + 0.25 * octave(g32, 32, x, y);
      }
      const b = Math.round(Math.max(0, Math.min(1, v)) * 255);
      const k = (y * S + x) * 4;
      p[k] = p[k + 1] = p[k + 2] = b;
      p[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  genCache.set(id, c);
  return c;
}
