// Motores de pincel (0.17). Puro: sem Pixi nem React.
//
// Um "motor" junta as três coisas que fazem um app de desenho ter a "mão" que tem:
//  1. ESTABILIZADOR — como a ponta segue o cursor (filtro adaptativo do GoodNotes, média ponderada e janela do Krita,
//     corda puxada do Photoshop, média + pós-correção do Clip Studio);
//  2. DINÂMICA — curva de pressão, pressão → espessura/opacidade, velocidade → espessura e a ENTRADA do traço
//     (a pressão cresce com a distância percorrida, então segurar a caneta parada no começo não vira uma "bola");
//  3. PONTA — fita vetorial contínua (fluida, sem serrilhado) ou CARIMBOS (dabs) com espaçamento, dureza, fluxo,
//     arredondamento e ângulo, como o motor de pixel do Krita, o pincel redondo do Photoshop e os pincéis do CSP.
//
// Implementado a partir do comportamento documentado desses apps (Krita é open source; nada foi copiado de código
// proprietário). O traço GUARDA a dinâmica e a ponta usadas (StrokeDyn): trocar de motor não muda o que já foi feito.

export type EngineId = "fluid" | "krita" | "photoshop" | "csp" | "custom";
export type Stabilizer = "none" | "adaptive" | "weighted" | "window" | "string";
export type PressureCurve = "linear" | "soft" | "firm" | "s";
export type RenderMode = "ribbon" | "dab";

export interface EngineCfg {
  /** Fita vetorial (fluida) ou carimbos. Pincéis que só funcionam de um jeito (marca-texto) ignoram. */
  render: RenderMode;
  stabilizer: Stabilizer;
  /** Força do estabilizador (0..1); somada ao controle "Estabilizar" da barra. */
  stabBoost: number;
  /** Ao soltar, a ponta alcança o cursor (linha de chegada do Krita / "catch-up" do Photoshop). */
  catchUp: boolean;
  curve: PressureCurve;
  /** Entrada: distância (em larguras do traço) até a pressão valer inteira. 0 = sem rampa. */
  rampIn: number;
  /** Velocidade → espessura com caneta (−1 rápido = mais fino … +1 rápido = mais grosso). */
  speedSize: number;
  /** Pós-correção do caminho (0..1), como a do Clip Studio. */
  postSmooth: number;
  /** Pressão → opacidade dos carimbos (0..1). */
  pressureOpacity: number;
}

export interface EngineDef { id: EngineId; label: string; like: string; hint: string; cfg: EngineCfg }

export const ENGINES: EngineDef[] = [
  {
    id: "fluid", label: "Fluido", like: "Para notas e escrita",
    hint: "Prioriza a fluidez: fita vetorial lisa, filtro adaptativo que quase não atrasa, entrada suave (sem bolinha no começo) e leve afinamento com a velocidade, como tinta.",
    cfg: { render: "ribbon", stabilizer: "adaptive", stabBoost: 0.15, catchUp: true, curve: "soft", rampIn: 1.6, speedSize: -0.25, postSmooth: 0.5, pressureOpacity: 0 },
  },
  {
    id: "krita", label: "Carimbo", like: "Pintura com carimbos",
    hint: "Carimbos com espaçamento, suavização ponderada pela distância e pressão linear. Ótimo para desenho e pintura.",
    cfg: { render: "dab", stabilizer: "weighted", stabBoost: 0.1, catchUp: true, curve: "linear", rampIn: 0.5, speedSize: 0, postSmooth: 0, pressureOpacity: 0 },
  },
  {
    id: "photoshop", label: "Firme", like: "Pincel redondo + corda",
    hint: "Carimbos e a suavização de \"corda puxada\": a ponta só anda quando o cursor se afasta mais que o raio da corda. Linhas retas e firmes.",
    cfg: { render: "dab", stabilizer: "string", stabBoost: 0.1, catchUp: true, curve: "linear", rampIn: 0.4, speedSize: 0, postSmooth: 0, pressureOpacity: 0 },
  },
  {
    id: "csp", label: "Painting", like: "Lineart limpo",
    hint: "Estabilização por média das últimas amostras + pós-correção, curva de pressão em S. Lineart limpo para HQ e mangá.",
    cfg: { render: "dab", stabilizer: "window", stabBoost: 0.2, catchUp: true, curve: "s", rampIn: 0.8, speedSize: 0, postSmooth: 0.35, pressureOpacity: 0 },
  },
];
export const DEFAULT_ENGINE: EngineId = "fluid";
export const engineDef = (id: EngineId) => ENGINES.find((e) => e.id === id) ?? ENGINES[0];

export const STABILIZERS: { id: Stabilizer; label: string; hint: string }[] = [
  { id: "none", label: "Nenhum", hint: "A ponta cola no cursor" },
  { id: "adaptive", label: "Adaptativo", hint: "Filtro One Euro: liso devagar, sem atraso rápido" },
  { id: "weighted", label: "Ponderado", hint: "Média ponderada pela distância" },
  { id: "window", label: "Média", hint: "Média das últimas amostras" },
  { id: "string", label: "Corda", hint: "Corda puxada: a ponta só anda além do raio" },
];
export const CURVES: { id: PressureCurve; label: string }[] = [
  { id: "linear", label: "Linear" }, { id: "soft", label: "Macia" }, { id: "firm", label: "Firme" }, { id: "s", label: "Em S" },
];

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : d);

export function cleanEngineCfg(raw: unknown, base: EngineCfg = ENGINES[0].cfg): EngineCfg {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = (raw && typeof raw === "object" ? raw : {}) as any;
  return {
    render: r.render === "dab" || r.render === "ribbon" ? r.render : base.render,
    stabilizer: STABILIZERS.some((s) => s.id === r.stabilizer) ? r.stabilizer : base.stabilizer,
    stabBoost: num(r.stabBoost, base.stabBoost, 0, 1),
    catchUp: typeof r.catchUp === "boolean" ? r.catchUp : base.catchUp,
    curve: CURVES.some((c) => c.id === r.curve) ? r.curve : base.curve,
    rampIn: num(r.rampIn, base.rampIn, 0, 6),
    speedSize: num(r.speedSize, base.speedSize, -1, 1),
    postSmooth: num(r.postSmooth, base.postSmooth, 0, 1),
    pressureOpacity: num(r.pressureOpacity, base.pressureOpacity, 0, 1),
  };
}

// ---------- curva de pressão ----------

/** Aplica a curva (0..1 → 0..1). */
export function pressureCurve(p: number, c: PressureCurve | undefined): number {
  const x = clamp(p, 0, 1);
  switch (c) {
    case "soft": return 1 - (1 - x) * (1 - x);          // engrossa com pouca força
    case "firm": return x * x;                           // precisa apertar
    case "s": return x * x * (3 - 2 * x);                // controle fino no meio
    default: return x;
  }
}

/**
 * Entrada do traço: multiplica a pressão por uma rampa que vai de ~0.35 a 1 ao longo de `rampIn` larguras de
 * caminho percorrido. Segurar a caneta parada no começo não engrossa nada (não anda → não cresce).
 */
export function rampFactors(pts: { x: number; y: number }[], width: number, rampIn: number): number[] {
  const n = pts.length, out = new Array<number>(n).fill(1);
  if (!(rampIn > 0) || n < 2) return out;
  const L = Math.max(1e-6, rampIn * width);
  let cum = 0;
  for (let i = 0; i < n; i++) {
    if (i) cum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const t = clamp(cum / L, 0, 1);
    out[i] = 0.35 + 0.65 * (t * t * (3 - 2 * t));
  }
  return out;
}

// ---------- estabilizadores (entrada em pixels de TELA) ----------

export interface RawSample { x: number; y: number; p: number; t: number }

export interface StabilizerState {
  /** Nova amostra crua → zero, um ou mais pontos estabilizados. */
  push(s: RawSample): RawSample[];
  /** Fim do traço: os pontos que faltam até a ponta alcançar `s` (se catch-up). */
  finish(s: RawSample, catchUp: boolean): RawSample[];
}

/** One Euro (Casiez): mesmo filtro do motor antigo, agora como estabilizador "adaptativo". */
function oneEuro(minCutoff: number, beta: number) {
  const alpha = (c: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * c) / dt);
  let started = false, px = 0, py = 0, dx = 0, dy = 0, rx = 0, ry = 0, pt = 0;
  return (s: RawSample): RawSample => {
    if (!started) { started = true; px = rx = s.x; py = ry = s.y; pt = s.t; return s; }
    const dt = Math.max(1e-3, (s.t - pt) / 1000); pt = s.t;
    const ad = alpha(1.5, dt);
    dx = ad * ((s.x - rx) / dt) + (1 - ad) * dx; dy = ad * ((s.y - ry) / dt) + (1 - ad) * dy;
    rx = s.x; ry = s.y;
    const speed = Math.hypot(dx, dy);
    const a = alpha(minCutoff + beta * speed, dt);
    px = a * s.x + (1 - a) * px; py = a * s.y + (1 - a) * py;
    return { x: px, y: py, p: s.p, t: s.t };
  };
}

/**
 * Cria o estabilizador. `amount` 0..1 (já com o reforço do motor). Todos devolvem pontos em ordem e terminam,
 * com catch-up, exatamente onde a caneta soltou.
 */
export function makeStabilizer(kind: Stabilizer, amount: number): StabilizerState {
  const a = clamp(amount, 0, 1);
  let last: RawSample | null = null;
  const done = (s: RawSample, catchUp: boolean, emit: RawSample[] = []): RawSample[] => {
    if (!catchUp || !last) return emit;
    // alcança o cursor em passos curtos (sem pular): a ponta "chega" sem um traço reto artificial longo
    const d = Math.hypot(s.x - last.x, s.y - last.y);
    const steps = Math.min(12, Math.ceil(d / 3));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      emit.push({ x: last.x + (s.x - last.x) * t, y: last.y + (s.y - last.y) * t, p: last.p + (s.p - last.p) * t, t: s.t });
    }
    return emit;
  };
  if (kind === "none" || a < 0.02) {
    return { push: (s) => [s], finish: () => [] };
  }
  if (kind === "adaptive") {
    const f = oneEuro(28 - 25.5 * a, 0.045 + 0.03 * a);
    return { push: (s) => [(last = f(s))], finish: (s, c) => done(s, c) };
  }
  if (kind === "weighted") {
    // Krita "ponderado": quanto menor o passo em relação à distância de suavização, mais a ponta segura.
    const dist = 4 + 60 * a;
    return {
      push: (s) => {
        if (!last) return [(last = s)];
        const d = Math.hypot(s.x - last.x, s.y - last.y);
        const w = clamp(d / dist, 0.06, 1) * (1 - 0.6 * a) + 0.06;
        last = { x: last.x + (s.x - last.x) * Math.min(1, w), y: last.y + (s.y - last.y) * Math.min(1, w), p: last.p + (s.p - last.p) * 0.5, t: s.t };
        return [last];
      },
      finish: (s, c) => done(s, c),
    };
  }
  if (kind === "window") {
    // média ponderada (gaussiana) das últimas N amostras — o "estabilizador" do Krita e a estabilização do CSP
    const N = Math.max(2, Math.round(3 + 26 * a));
    const buf: RawSample[] = [];
    return {
      push: (s) => {
        buf.push(s);
        if (buf.length > N) buf.shift();
        let sx = 0, sy = 0, sp = 0, sw = 0;
        for (let i = 0; i < buf.length; i++) {
          const k = Math.exp(-(((buf.length - 1 - i) / N) ** 2) * 2);
          sx += buf[i].x * k; sy += buf[i].y * k; sp += buf[i].p * k; sw += k;
        }
        last = { x: sx / sw, y: sy / sw, p: sp / sw, t: s.t };
        return [last];
      },
      finish: (s, c) => done(s, c),
    };
  }
  // "string": corda puxada (Photoshop / lazy nudge). A ponta fica parada dentro do raio e, fora dele, é arrastada.
  const R = 2 + 38 * a;
  return {
    push: (s) => {
      if (!last) return [(last = s)];
      const dx = s.x - last.x, dy = s.y - last.y, d = Math.hypot(dx, dy);
      if (d <= R) { last = { ...last, p: last.p + (s.p - last.p) * 0.3 }; return []; }
      const k = (d - R) / d;
      last = { x: last.x + dx * k, y: last.y + dy * k, p: s.p, t: s.t };
      return [last];
    },
    finish: (s, c) => done(s, c),
  };
}

// ---------- ponta de carimbos (dabs) ----------

export interface DabTip {
  /** Espaçamento entre carimbos (fração do diâmetro). */
  spacing: number;
  /** 0 = borda macia (aerógrafo) … 1 = borda dura. */
  hardness: number;
  /** Opacidade de CADA carimbo (acumula onde se sobrepõem, como o fluxo do Photoshop/Krita). */
  flow: number;
  /** 1 = redonda, menor = achatada (pena de caligrafia). */
  roundness: number;
  /** Ângulo da ponta achatada (graus). */
  angle: number;
  /** A ponta gira com a direção do traço. */
  follow: boolean;
  /** Variação aleatória do tamanho (0..1), com semente fixa por traço (desenha igual sempre). */
  jitter: number;
  // ---- 0.20 (pincéis do Clip Studio): tudo opcional, ausente = comportamento antigo ----
  /** Imagem da ponta (id de recurso, ver core/assets.ts). Sem ela, círculo com a dureza. */
  image?: string;
  /** Giro aleatório de cada carimbo (0..1 = até ±180°). */
  rotRandom?: number;
  /** Spray: carimbos espalhados num círculo de raio `scatter × raio` em volta do caminho. */
  scatter?: number;
  /** Spray: carimbos por passo. */
  count?: number;
  /** Variação de cor por carimbo: matiz (fração de ±180°), saturação e brilho (0..1). */
  hueJ?: number;
  satJ?: number;
  valJ?: number;
  // ---- 0.30 (estúdio do pincel) ----
  /** Forma da ponta sem imagem (padrão: redonda). */
  shape?: TipShape;
  /** Espelhar a ponta na horizontal / vertical; espelhar ao acaso a cada carimbo. */
  flipX?: boolean;
  flipY?: boolean;
  flipRandom?: boolean;
  /** Espaçamento fixo em px do mundo (ignora `spacing`). */
  spacingPx?: number;
  // ---- 0.30 níveis 2–4 ----
  /** Segunda cor do pincel (#RRGGBB), misturada pela dinâmica "mix". */
  color2?: string;
  /** Bordas molhadas (0..1): o miolo do carimbo fica mais claro que a borda (aquarela). */
  wet?: number;
  /** Pincel duplo: uma segunda ponta que RECORTA a primeira (só fica tinta onde as duas passam). */
  dual?: DualTip;
  /** Misturar com o papel: a tinta pega a cor que já está embaixo (`amount`) e a carrega pelo traço (`persist`). */
  mixCanvas?: { amount: number; persist: number };
}
export interface DualTip {
  shape?: TipShape;
  image?: string;
  /** Tamanho relativo à ponta principal. */
  size: number;
  spacing: number;
  scatter: number;
  count: number;
  hardness: number;
}
export const DEFAULT_DUAL: DualTip = { shape: "chalk", size: 0.5, spacing: 0.25, scatter: 1.2, count: 2, hardness: 0.7 };
export type TipShape = "round" | "square" | "triangle" | "star" | "diamond" | "line" | "bristles" | "chalk" | "splatter" | "leaf" | "rake" | "hair" | "dry";
export const TIP_SHAPES: { id: TipShape; label: string }[] = [
  { id: "round", label: "Redonda" }, { id: "square", label: "Quadrada" }, { id: "triangle", label: "Triângulo" },
  { id: "star", label: "Estrela" }, { id: "diamond", label: "Losango" }, { id: "line", label: "Linha" },
  { id: "bristles", label: "Cerdas" }, { id: "chalk", label: "Giz" }, { id: "splatter", label: "Respingo" }, { id: "leaf", label: "Folha" },
  // 0.32: linhas paralelas bem separadas (rastelo), fios finos (cabelo) e cerdas falhadas de larguras variadas (pincel seco)
  { id: "rake", label: "Rastelo" }, { id: "hair", label: "Fios" }, { id: "dry", label: "Seco" },
];
export const DEFAULT_TIP: DabTip = { spacing: 0.08, hardness: 0.88, flow: 1, roundness: 1, angle: 0, follow: false, jitter: 0 };

export function cleanTip(raw: unknown, base: DabTip = DEFAULT_TIP): DabTip {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = (raw && typeof raw === "object" ? raw : {}) as any;
  return {
    spacing: num(r.spacing, base.spacing, 0.01, 10), hardness: num(r.hardness, base.hardness, 0, 1), flow: num(r.flow, base.flow, 0.01, 1),
    roundness: num(r.roundness, base.roundness, 0.05, 1), angle: num(r.angle, base.angle, -180, 180),
    follow: typeof r.follow === "boolean" ? r.follow : base.follow, jitter: num(r.jitter, base.jitter, 0, 1),
    ...extraTip(r, base),
  };
}

const ASSET_ID = /^[a-z]+:[\w.-]{1,80}$/;
function extraTip(r: Record<string, unknown>, base: DabTip): Partial<DabTip> {
  const out: Partial<DabTip> = {};
  const img = typeof r.image === "string" ? r.image : base.image;
  if (img && ASSET_ID.test(img)) out.image = img;
  const opt = (k: "rotRandom" | "scatter" | "count" | "hueJ" | "satJ" | "valJ", hi: number, int = false) => {
    const v = num(r[k], base[k] ?? 0, 0, hi);
    if (v > 0) out[k] = int ? Math.max(1, Math.round(v)) : v;
  };
  opt("rotRandom", 1); opt("scatter", 8); opt("count", 16, true); opt("hueJ", 1); opt("satJ", 1); opt("valJ", 1);
  const shape = typeof r.shape === "string" ? r.shape : base.shape;
  if (shape && shape !== "round" && TIP_SHAPES.some((t) => t.id === shape)) out.shape = shape as TipShape;
  for (const k of ["flipX", "flipY", "flipRandom"] as const) if ((typeof r[k] === "boolean" ? r[k] : base[k]) === true) out[k] = true;
  const px = num(r.spacingPx, base.spacingPx ?? 0, 0, 2000);
  if (px > 0) out.spacingPx = Math.max(0.3, px);
  const c2 = typeof r.color2 === "string" ? r.color2 : base.color2;
  if (c2 && /^#[0-9a-f]{6}$/i.test(c2)) out.color2 = c2;
  const wet = num(r.wet, base.wet ?? 0, 0, 1);
  if (wet > 0) out.wet = wet;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d: any = r.dual && typeof r.dual === "object" ? r.dual : base.dual;
  if (d) {
    const sh = TIP_SHAPES.some((t) => t.id === d.shape) ? d.shape : undefined;
    out.dual = {
      ...(sh && sh !== "round" ? { shape: sh } : {}),
      ...(typeof d.image === "string" && ASSET_ID.test(d.image) ? { image: d.image } : {}),
      size: num(d.size, DEFAULT_DUAL.size, 0.05, 4), spacing: num(d.spacing, DEFAULT_DUAL.spacing, 0.02, 4),
      scatter: num(d.scatter, DEFAULT_DUAL.scatter, 0, 8), count: Math.round(num(d.count, DEFAULT_DUAL.count, 1, 16)),
      hardness: num(d.hardness, DEFAULT_DUAL.hardness, 0, 1),
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mc: any = r.mixCanvas && typeof r.mixCanvas === "object" ? r.mixCanvas : base.mixCanvas;
  if (mc) {
    const amount = num(mc.amount, 0, 0, 1);
    if (amount > 0) out.mixCanvas = { amount, persist: num(mc.persist, 0.7, 0, 0.99) };
  }
  return out;
}

export interface Dab {
  x: number; y: number; r: number; a: number; rot: number;
  /** variação de cor (−1..1 cada) */
  dh?: number; ds?: number; dv?: number;
  /** 0.30: proporção própria do carimbo (sem = a da ponta) e espelhamento */
  ro?: number; fx?: boolean; fy?: boolean;
  /** 0.30: mistura com a segunda cor (0..1), giro da matiz (voltas), cor pega do papel (0xRRGGBB) */
  mx?: number; hs?: number; pick?: number;
  /** Cor final do carimbo (0xRRGGBB), calculada em core/strokeMesh.ts quando há variação de cor */
  col?: number;
}

/** Amostra do caminho para os carimbos. Campos opcionais vêm das dinâmicas (core/dynamics.ts). */
export interface DabSample { x: number; y: number; r: number; a: number; /** giro extra (rad) */ rot?: number; /** fator da proporção */ ro?: number; /** fator do spray */ sc?: number; /** mistura / matiz / cor do papel */ mx?: number; hs?: number; pick?: number }

/** Modulação por carimbo (sensor "aleatório"): recebe o carimbo pronto e um sorteio 0..1. */
export type DabMod = (d: Dab, rnd: () => number) => void;

/** Números pseudoaleatórios estáveis (mulberry32) a partir de uma semente. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Carimbos ao longo de amostras com raio (centro + raio já com pressão/afilamento) e alfa por amostra.
 * Anda pelo caminho e põe um carimbo a cada `spacing × diâmetro` (ou `spacingPx`; mínimo 0.3 px do mundo),
 * interpolando raio, alfa e o que as dinâmicas mandarem (giro, proporção, spray).
 */
export function dabsAlong(samples: DabSample[], tip: DabTip, seed = 1, mod?: DabMod): Dab[] {
  const out: Dab[] = [];
  if (!samples.length) return out;
  const rnd = rng(seed);
  const base = (tip.angle * Math.PI) / 180;
  const jit = (r: number) => (tip.jitter > 0 ? r * (1 - tip.jitter * 0.6 * rnd()) : r);
  const spray = (tip.scatter ?? 0) > 0, count = spray ? Math.max(1, tip.count ?? 1) : 1;
  const rr = tip.rotRandom ?? 0, hj = tip.hueJ ?? 0, sj = tip.satJ ?? 0, vj = tip.valJ ?? 0;
  const color = hj > 0 || sj > 0 || vj > 0;
  const hasRo = samples.some((s) => s.ro !== undefined);
  const flip = !!(tip.flipX || tip.flipY || tip.flipRandom);
  const emit = (x: number, y: number, r: number, a: number, rot: number, ro?: number, sc?: number, c?: { mx?: number; hs?: number; pick?: number }) => {
    for (let k = 0; k < count; k++) {
      let px = x, py = y;
      if (spray) {
        // ponto uniforme num disco de raio scatter × r
        const ang = rnd() * Math.PI * 2, dist = Math.sqrt(rnd()) * tip.scatter! * (sc ?? 1) * r;
        px += Math.cos(ang) * dist; py += Math.sin(ang) * dist;
      }
      const d: Dab = { x: px, y: py, r: jit(r), a, rot: rr > 0 ? rot + (rnd() - 0.5) * 2 * Math.PI * rr : rot };
      if (color) { d.dh = (rnd() * 2 - 1) * hj; d.ds = (rnd() * 2 - 1) * sj; d.dv = (rnd() * 2 - 1) * vj; }
      if (hasRo && ro !== undefined) d.ro = tip.roundness * ro;
      if (flip) {
        const fx = !!tip.flipX !== (!!tip.flipRandom && rnd() < 0.5), fy = !!tip.flipY !== (!!tip.flipRandom && rnd() < 0.5);
        if (fx) d.fx = true;
        if (fy) d.fy = true;
      }
      if (c) { if (c.mx !== undefined) d.mx = c.mx; if (c.hs !== undefined) d.hs = c.hs; if (c.pick !== undefined) d.pick = c.pick; }
      if (mod) mod(d, rnd);
      out.push(d);
    }
  };
  const lerp = (a: number | undefined, b: number | undefined, t: number) => (a === undefined || b === undefined ? a : a + (b - a) * t);
  // giro: pelo caminho mais curto (o sensor de direção volta de 360° para 0°)
  const lerpAng = (a: number | undefined, b: number | undefined, t: number) => {
    if (a === undefined || b === undefined) return a ?? 0;
    let d = (b - a) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
    return a + d * t;
  };
  const first = samples[0];
  let dir = 0;
  if (samples.length > 1) dir = Math.atan2(samples[1].y - first.y, samples[1].x - first.x);
  const hasC = samples.some((s) => s.mx !== undefined || s.hs !== undefined || s.pick !== undefined);
  const cAt = (p: DabSample, q: DabSample, t: number) => (hasC ? { mx: lerp(p.mx, q.mx, t), hs: lerp(p.hs, q.hs, t), pick: t < 0.5 ? p.pick : q.pick ?? p.pick } : undefined);
  emit(first.x, first.y, first.r, first.a, (tip.follow ? dir + base : base) + (first.rot ?? 0), first.ro, first.sc, cAt(first, first, 0));
  let carry = 0; // distância andada desde o último carimbo
  const px = tip.spacingPx ?? 0;
  for (let i = 1; i < samples.length; i++) {
    const p = samples[i - 1], q = samples[i];
    const seg = Math.hypot(q.x - p.x, q.y - p.y);
    if (seg < 1e-6) continue;
    dir = Math.atan2(q.y - p.y, q.x - p.x);
    let t = 0;
    for (let guard = 0; guard < 10000; guard++) {
      const r = p.r + (q.r - p.r) * t;
      const step = Math.max(0.3, px > 0 ? px : 2 * r * tip.spacing);
      const need = step - carry;
      const left = seg * (1 - t);
      if (need > left) { carry += left; break; }
      t += need / seg;
      carry = 0;
      const r2 = p.r + (q.r - p.r) * t;
      emit(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, r2, p.a + (q.a - p.a) * t,
        (tip.follow ? dir + base : base) + lerpAng(p.rot, q.rot, t), lerp(p.ro, q.ro, t), lerp(p.sc, q.sc, t), cAt(p, q, t));
    }
  }
  return out;
}
