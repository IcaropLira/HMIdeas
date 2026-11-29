// Dinâmicas do pincel (0.30): cada parâmetro (tamanho, opacidade, fluxo, rotação, proporção, spray) pode ser ligado
// a um SENSOR (pressão, inclinação, velocidade, direção, distância, aleatório…) através de uma CURVA própria.
// Puro: sem Pixi nem React. Quem usa é core/strokeMesh.ts (por ponto do traço) e core/engine.ts (por carimbo).
//
// Saída de um parâmetro: o sensor (0..1) passa pela curva (0..1) e vira um FATOR entre `min` e 1
// (rotação: um giro de até `amount` × 360°). Sensor sem dado (inclinação com mouse) = fator neutro.

export type SensorId = "pressure" | "tilt" | "tiltDir" | "speed" | "direction" | "distance" | "fade" | "random" | "strokeRandom";

export const SENSORS: { id: SensorId; label: string; hint: string }[] = [
  { id: "pressure", label: "Pressão", hint: "Força da caneta (mouse conta como pressão total)" },
  { id: "tilt", label: "Inclinação", hint: "Quanto a caneta está deitada (só canetas com inclinação)" },
  { id: "tiltDir", label: "Direção da inclinação", hint: "Para onde a caneta aponta" },
  { id: "speed", label: "Velocidade", hint: "Rápido = 1, devagar = 0" },
  { id: "direction", label: "Direção do traço", hint: "Ângulo do movimento (0..360°)" },
  { id: "distance", label: "Distância", hint: "Cresce de 0 a 1 ao longo do comprimento escolhido" },
  { id: "fade", label: "Desvanecer", hint: "Começa em 1 e cai a 0 ao longo do comprimento escolhido" },
  { id: "random", label: "Aleatório (cada carimbo)", hint: "Um valor novo a cada carimbo" },
  { id: "strokeRandom", label: "Aleatório (cada traço)", hint: "Um valor por traço" },
];

export type CurvePreset = "linear" | "soft" | "firm" | "convex" | "concave" | "s" | "invS" | "custom";
export const CURVE_PRESETS: { id: CurvePreset; label: string }[] = [
  { id: "linear", label: "Linear" }, { id: "soft", label: "Suave" }, { id: "firm", label: "Forte" },
  { id: "convex", label: "Convexa" }, { id: "concave", label: "Côncava" }, { id: "s", label: "Em S" },
  { id: "invS", label: "S invertido" }, { id: "custom", label: "Personalizada" },
];

export interface CurveSpec {
  preset: CurvePreset;
  /** Pontos da curva personalizada (x, y em 0..1), ordenados por x; o primeiro e o último são as pontas (x = 0 e 1). */
  pts?: [number, number][];
  /** Saída invertida (1 − y). */
  invert?: boolean;
  /** Limites de entrada: abaixo de `lo` conta 0, acima de `hi` conta 1. */
  lo?: number;
  hi?: number;
}

export interface ParamDyn {
  on: boolean;
  sensor: SensorId;
  curve: CurveSpec;
  /** Fator com o sensor em 0 (0..1). Ex.: tamanho mínimo. */
  min: number;
  /** Rotação: giro máximo (0..1 = até 360°). Mistura de cor: mistura máxima. Matiz: fração da volta. */
  amount?: number;
}

export type DynParam = "size" | "opacity" | "flow" | "rotation" | "roundness" | "scatter" | "mix" | "hue";
export const DYN_PARAMS: DynParam[] = ["size", "opacity", "flow", "rotation", "roundness", "scatter", "mix", "hue"];

export interface BrushDynamics {
  size?: ParamDyn;
  opacity?: ParamDyn;
  flow?: ParamDyn;
  rotation?: ParamDyn;
  roundness?: ParamDyn;
  scatter?: ParamDyn;
  /** 0.30 (nível 2): mistura da cor principal com a segunda cor do pincel (`amount` = mistura máxima). */
  mix?: ParamDyn;
  /** 0.30 (nível 2): giro da matiz (`amount` = até 1 volta). */
  hue?: ParamDyn;
  /** Comprimento (px do mundo) dos sensores distância e desvanecer. */
  fadeLen?: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : d);

export const defaultParam = (p: DynParam): ParamDyn => ({
  on: true,
  sensor: p === "rotation" ? "direction" : p === "scatter" || p === "hue" ? "random" : "pressure",
  curve: { preset: "linear" },
  min: p === "size" ? 0.2 : p === "roundness" ? 0.3 : 0,
  ...(p === "rotation" || p === "mix" ? { amount: 1 } : p === "hue" ? { amount: 0.1 } : {}),
});

function cleanCurve(raw: unknown): CurveSpec {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = (raw && typeof raw === "object" ? raw : {}) as any;
  const preset: CurvePreset = CURVE_PRESETS.some((c) => c.id === r.preset) ? r.preset : "linear";
  const out: CurveSpec = { preset };
  if (preset === "custom" && Array.isArray(r.pts)) {
    const pts = (r.pts as unknown[])
      .filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && Number.isFinite(v)))
      .map(([x, y]) => [clamp(x, 0, 1), clamp(y, 0, 1)] as [number, number])
      .slice(0, 16)
      .sort((a, b) => a[0] - b[0]);
    out.pts = pts;
  }
  if (r.invert === true) out.invert = true;
  const lo = num(r.lo, 0, 0, 0.95), hi = num(r.hi, 1, 0.05, 1);
  if (lo > 0 && lo < hi) out.lo = lo;
  if (hi < 1 && hi > lo) out.hi = hi;
  return out;
}

function cleanParam(raw: unknown, p: DynParam): ParamDyn | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = raw as any;
  const d = defaultParam(p);
  const out: ParamDyn = {
    on: r.on !== false,
    sensor: SENSORS.some((s) => s.id === r.sensor) ? r.sensor : d.sensor,
    curve: cleanCurve(r.curve),
    min: num(r.min, d.min, 0, 1),
  };
  if (p === "rotation" || p === "mix" || p === "hue") out.amount = num(r.amount, d.amount ?? 1, 0, 1);
  return out;
}

/** Valida dinâmicas vindas de preset/arquivo (campos desconhecidos caem fora). Sem nada ligado = undefined. */
export function cleanDynamics(raw: unknown): BrushDynamics | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = raw as any;
  const out: BrushDynamics = {};
  for (const p of DYN_PARAMS) {
    const v = cleanParam(r[p], p);
    if (v) out[p] = v;
  }
  if (typeof r.fadeLen === "number") out.fadeLen = num(r.fadeLen, 400, 10, 20000);
  return DYN_PARAMS.some((p) => out[p]) ? out : undefined;
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/** Curva personalizada: spline cardinal pelos pontos (o primeiro vale em x = 0 e o último em x = 1). */
function customCurve(pts: [number, number][], x: number): number {
  if (pts.length < 2) return x;
  const P: [number, number][] = pts.map((p) => [p[0], p[1]]);
  P[0][0] = 0;
  P[P.length - 1][0] = 1;
  let i = 0;
  while (i < P.length - 2 && x > P[i + 1][0]) i++;
  const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
  const span = p2[0] - p1[0];
  const t = span > 1e-6 ? clamp((x - p1[0]) / span, 0, 1) : 0;
  const t2 = t * t, t3 = t2 * t;
  // tangentes escaladas pelo intervalo (spline de Hermite cardinal)
  const m1 = ((p2[1] - p0[1]) / Math.max(1e-6, p2[0] - p0[0])) * span;
  const m2 = ((p3[1] - p1[1]) / Math.max(1e-6, p3[0] - p1[0])) * span;
  const y = (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
  return clamp(y, 0, 1);
}

/** Avalia a curva em x (0..1) → 0..1. */
export function evalCurve(c: CurveSpec, x: number): number {
  const lo = c.lo ?? 0, hi = c.hi ?? 1;
  x = clamp(hi - lo > 1e-6 ? (x - lo) / (hi - lo) : x, 0, 1);
  let y: number;
  switch (c.preset) {
    case "soft": y = 1 - (1 - x) * (1 - x); break;
    case "firm": y = x * x; break;
    case "convex": y = 1 - Math.pow(1 - x, 3); break;
    case "concave": y = x * x * x; break;
    case "s": y = smooth(smooth(x) * 0.5 + x * 0.5); break;
    case "invS": y = clamp(x + (x - smooth(x)) * 1.2, 0, 1); break;
    case "custom": y = customCurve(c.pts ?? [], x); break;
    default: y = x;
  }
  return c.invert ? 1 - y : y;
}

/** Fator do parâmetro dado o valor do sensor (já 0..1). */
export const paramFactor = (pd: ParamDyn, v: number) => pd.min + (1 - pd.min) * evalCurve(pd.curve, v);
/** Giro (radianos) do parâmetro de rotação. */
export const paramRotation = (pd: ParamDyn, v: number) => evalCurve(pd.curve, v) * 2 * Math.PI * (pd.amount ?? 1);

/** Valor 0..`amount` (mistura de cor, giro da matiz). */
export const paramAmount = (pd: ParamDyn, v: number) => evalCurve(pd.curve, v) * (pd.amount ?? 1);

/** Ponto de entrada dos sensores (o mesmo de InkPoint, com inclinação opcional em graus). */
export interface SensorPoint { x: number; y: number; p: number; tx?: number; ty?: number }

/** Parâmetros ativos (ligados). */
export function activeParams(d: BrushDynamics | undefined): [DynParam, ParamDyn][] {
  if (!d) return [];
  return DYN_PARAMS.flatMap((p) => (d[p]?.on ? [[p, d[p]!] as [DynParam, ParamDyn]] : []));
}

/**
 * Valores de um sensor por ponto (0..1), ou null quando não há dado (inclinação sem caneta) ou quando o valor é
 * por carimbo ("random", aplicado em core/engine.ts → dabsAlong).
 */
export function sensorSeries(sensor: SensorId, pts: SensorPoint[], w0: number, seed: number, fadeLen = 400): number[] | null {
  const n = pts.length;
  const mouse = !pts.some((p) => Math.abs(p.p - 0.5) > 1e-6);
  switch (sensor) {
    case "pressure":
      return pts.map((p) => (mouse ? 1 : clamp(p.p, 0, 1)));
    case "tilt": {
      if (!pts.some((p) => p.tx || p.ty)) return null;
      return pts.map((p) => clamp(Math.hypot(p.tx ?? 0, p.ty ?? 0) / 70, 0, 1));
    }
    case "tiltDir": {
      if (!pts.some((p) => p.tx || p.ty)) return null;
      return pts.map((p) => ((Math.atan2(p.ty ?? 0, p.tx ?? 0) / (2 * Math.PI)) + 1) % 1);
    }
    case "speed": {
      const out = new Array<number>(n).fill(0);
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        const d = Math.hypot(b.x - a.x, b.y - a.y) / (i === 0 || i === n - 1 ? 1 : 2);
        out[i] = clamp(d / (Math.max(1, w0) * 3), 0, 1);
      }
      // suaviza (a amostragem por evento deixa a velocidade aos pulos)
      for (let pass = 0; pass < 3; pass++) for (let i = 1; i < n - 1; i++) out[i] = 0.25 * out[i - 1] + 0.5 * out[i] + 0.25 * out[i + 1];
      return out;
    }
    case "direction": {
      const out = new Array<number>(n).fill(0);
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
        out[i] = ((Math.atan2(b.y - a.y, b.x - a.x) / (2 * Math.PI)) + 1) % 1;
      }
      return out;
    }
    case "distance":
    case "fade": {
      const out = new Array<number>(n).fill(0);
      let cum = 0;
      for (let i = 0; i < n; i++) {
        if (i > 0) cum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        const v = clamp(cum / Math.max(1, fadeLen), 0, 1);
        out[i] = sensor === "fade" ? 1 - v : v;
      }
      return out;
    }
    case "strokeRandom": {
      let s = (seed * 2654435761) >>> 0;
      s ^= s >>> 13; s = Math.imul(s, 0x5bd1e995) >>> 0; s ^= s >>> 15;
      const v = (s >>> 0) / 4294967296;
      return new Array<number>(n).fill(v);
    }
    default:
      return null;
  }
}

/** Resultado por ponto (ausente = parâmetro desligado / neutro). */
export interface PointDyn {
  size?: number[];
  alpha?: number[];
  rot?: number[];
  ro?: number[];
  sc?: number[];
  /** Mistura com a segunda cor (0..1) e giro da matiz (voltas). */
  mx?: number[];
  hs?: number[];
  /** Parâmetros com sensor aleatório por carimbo. */
  perDab: [DynParam, ParamDyn][];
}

/** Aplica as dinâmicas aos pontos do traço. */
export function pointDynamics(d: BrushDynamics | undefined, pts: SensorPoint[], w0: number, seed: number): PointDyn {
  const out: PointDyn = { perDab: [] };
  const n = pts.length;
  const mul = (a: number[] | undefined, f: number[]) => (a ? a.map((v, i) => v * f[i]) : f);
  for (const [p, pd] of activeParams(d)) {
    if (pd.sensor === "random") { out.perDab.push([p, pd]); continue; }
    const s = sensorSeries(pd.sensor, pts, w0, seed, d?.fadeLen);
    if (!s) continue;
    if (p === "rotation") { out.rot = s.map((v) => paramRotation(pd, v)); continue; }
    if (p === "mix" || p === "hue") { const a = s.map((v) => paramAmount(pd, v)); if (p === "mix") out.mx = a; else out.hs = a; continue; }
    const f = s.map((v) => paramFactor(pd, v));
    if (p === "size") out.size = f;
    else if (p === "opacity" || p === "flow") out.alpha = mul(out.alpha, f);
    else if (p === "roundness") out.ro = f;
    else if (p === "scatter") out.sc = f;
  }
  if (out.size && out.size.length !== n) out.size = undefined;
  return out;
}

/** Converte a dinâmica antiga (afinar com pressão + curva) em um parâmetro de tamanho equivalente. */
export function legacySizeParam(thinning: number, minSize: number, gamma: number): ParamDyn | undefined {
  if (thinning <= 0.01) return undefined;
  const preset: CurvePreset = gamma < 0.85 ? "soft" : gamma > 1.3 ? "firm" : "linear";
  return { on: true, sensor: "pressure", curve: { preset }, min: clamp(1 - thinning * (1 - minSize), 0, 1) };
}
