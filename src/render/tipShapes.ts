// Pontas e texturas geradas (0.30): forma da ponta (redonda, quadrada, triângulo, estrela, losango, linha) com a
// dureza da borda, o CONTORNO de qualquer ponta (cursor do pincel) e texturas de papel prontas ("gen:*").
// Só canvas 2D: serve ao Pixi (Texture.from) e às prévias do estúdio do pincel.
import type { TipShape } from "../core/engine";

export const TIP_PX = 128;
const canvasCache = new Map<string, HTMLCanvasElement>();

function shapePath(g: CanvasRenderingContext2D, shape: TipShape, c: number, r: number) {
  g.beginPath();
  if (shape === "square") g.rect(c - r, c - r, 2 * r, 2 * r);
  else if (shape === "line") g.rect(c - r, c - r * 0.12, 2 * r, r * 0.24);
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
export function tipCanvas(shape: TipShape | undefined, hardness: number): HTMLCanvasElement {
  const sh = shape ?? "round";
  const k = Math.round(Math.max(0, Math.min(1, hardness)) * 10);
  const key = `${sh}|${k}`;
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
    if (blur < 0.5) { shapePath(g, sh, R, r); g.fill(); }
    else {
      g.shadowColor = "#fff";
      g.shadowBlur = blur;
      g.shadowOffsetX = TIP_PX * 4;
      g.translate(-TIP_PX * 4, 0);
      shapePath(g, sh, R, r);
      g.fill();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.shadowColor = "transparent";
      // miolo sólido proporcional à dureza
      if (h > 0.2) { shapePath(g, sh, R, r * (0.3 + 0.6 * h)); g.fill(); }
    }
  }
  canvasCache.set(key, c);
  return c;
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
