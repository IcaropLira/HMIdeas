// Registro de brushes (pincéis). Puro: sem Pixi, sem React. Só DESCREVE como cada brush se comporta;
// quem calcula a malha é core/strokeMesh.ts e quem pinta é render/strokeDraw.ts.
//
// Um traço guarda o `brush` (id) E uma fotografia da dinâmica (`dyn`, ver StrokeDyn em model.ts), então
// ajustar ou apagar um brush aqui não reescreve o que já foi desenhado. Arquivos antigos (sem `brush`/`dyn`)
// abrem como "pen" e usam os valores atuais do brush registrado.
import { LayerBlend, StrokeDyn } from "./model";
import { DEFAULT_TIP, DabTip, EngineCfg, STABILIZERS, Stabilizer, cleanTip } from "./engine";
import { BrushDynamics, cleanDynamics } from "./dynamics";

/** Brush de contorno: o traço vira uma malha de triângulos de largura variável (sem triangulação de polígono). */
export interface OutlineBrush {
  kind: "outline";
  id: string;
  label: string;
  /** Multiplica a espessura escolhida no controle (marca-texto é bem mais largo que a caneta). */
  size: number;
  /** Resposta à pressão com caneta real: 0 = largura constante. */
  thinning: number;
  /** Idem, para mouse/dedo, onde a "pressão" vem da velocidade do traço (rápido = fino). */
  simThinning: number;
  /** Suavização geométrica do caminho (tira o serrilhado do mouse sem atrasar a ponta). */
  smoothing: number;
  /** Estabilizador: quanto a ponta "segue de longe" o cursor (filtro adaptativo; 0 = cola no cursor). */
  streamline: number;
  /** Afilamento fixo das pontas (0..1). null = usa o controle "Afilamento" do usuário. */
  taper: number | null;
  /** Pontas arredondadas (true) ou retas, como um marca-texto chanfrado (false). */
  round: boolean;
  /** Opacidade própria do brush; é multiplicada pelo controle de opacidade do usuário. */
  opacity: number;
  /** "multiply" escurece o que está embaixo (marca-texto de verdade, não tampa o texto). */
  /** 0.30: qualquer modo de mesclagem das camadas (antes só normal/multiplicar). */
  blend: LayerBlend;
  /** Cor sugerida ao escolher o brush (marca-texto → amarelo). Sem isso, mantém a cor atual. */
  defaultColor?: string;
  /** Texto curto para a dica do painel. */
  hint: string;
  /** Fração da largura que sobra com pressão zero (0..1). Padrão 0.35. */
  minSize?: number;
  /** Quanto do afilamento vale no início do traço (0..1). Padrão 0.5. */
  taperStart?: number;
  /** Curva de pressão (p^gamma). Padrão 1. */
  pressureCurve?: number;
  /** Ponta (0.17): "auto" segue o motor; "ribbon"/"dab" fixam (marca-texto é sempre fita, aerógrafo sempre carimbo). */
  render?: "auto" | "ribbon" | "dab";
  /** Ponta de carimbos própria do pincel (sem ela, uma ponta redonda e firme). */
  tip?: Partial<DabTip>;
  /** Pressão → opacidade (pincéis de pintura). */
  pressureOpacity?: number;
  /** Textura de papel no traço (0.20; pincéis do Clip Studio). 0.30: giro e inverter. */
  texture?: { id: string; scale: number; density: number; rotation?: number; invert?: boolean };
  /** 0.30: sensores e curvas por parâmetro (estúdio do pincel). Substituem o "afinar com pressão" antigo. */
  dynamics?: BrushDynamics;
  /** 0.30: estabilizador próprio do pincel (sem = o do motor, reforçado por `streamline`). */
  stab?: { mode: Stabilizer; level: number };
  /** Espessura sugerida ao escolher o pincel (px). */
  defaultWidth?: number;
  /** Categoria no painel (0.20): pincéis do Clip Studio ficam juntos. */
  group?: string;
  /** 0.32: palavras extras para a busca do painel (nomes em inglês, sinônimos). */
  tags?: string;
  /** 0.32: o pincel é de outra ferramenta. Escolher ele troca para a borracha ou para o desfocar/esfumar. */
  use?: BrushUse;
}

/** Ferramenta de um pincel que não pinta: borracha, desfocar ou esfumar (ver `pickBrush` em core/store.ts). */
export type BrushUse = "eraser" | "blur" | "smudge";
const BRUSH_USES: BrushUse[] = ["eraser", "blur", "smudge"];
/** `use` validado (presets importados podem trazer qualquer coisa). */
export const brushUse = (b: Pick<Brush, "use">): BrushUse | undefined => (BRUSH_USES.includes(b.use as BrushUse) ? b.use : undefined);

export type Brush = OutlineBrush;

export const DEFAULT_MIN_SIZE = 0.35;
export const DEFAULT_TAPER_START = 0.5;
export const DEFAULT_PRESSURE_CURVE = 1;

/**
 * Dinâmica "congelada" de um brush, para gravar no traço. Com o motor (`cfg`), entram a curva, a entrada, a
 * velocidade, a pós-correção e a ponta (fita ou carimbos). Sem motor = comportamento antigo (fita).
 */
export const brushDyn = (b: Brush, cfg?: EngineCfg): StrokeDyn => {
  const base: StrokeDyn = {
    thinning: b.thinning,
    simThinning: b.simThinning,
    minSize: b.minSize ?? DEFAULT_MIN_SIZE,
    smoothing: b.smoothing,
    round: b.round,
    taperStart: b.taperStart ?? DEFAULT_TAPER_START,
    gamma: b.pressureCurve ?? DEFAULT_PRESSURE_CURVE,
    blend: b.blend,
  };
  if (!cfg) return base;
  const dynamics = cleanDynamics(b.dynamics);
  const render = b.render === "ribbon" || b.render === "dab" ? b.render : cfg.render;
  return {
    ...base,
    // o motor "fluido" mantém a pós-suavização do pincel; os outros usam a pós-correção do motor
    smoothing: cfg.postSmooth >= 0.45 ? Math.max(b.smoothing, cfg.postSmooth) : cfg.postSmooth,
    curve: cfg.curve, rampIn: cfg.rampIn, speedSize: cfg.speedSize, render,
    ...(render === "dab" ? { tip: cleanTip(b.tip ?? {}, { ...DEFAULT_TIP, roundness: b.round ? 1 : 0.35, follow: !b.round }), pressureOpacity: Math.max(b.pressureOpacity ?? 0, cfg.pressureOpacity) } : {}),
    ...(b.texture ? { texture: { ...b.texture } } : {}),
    ...(dynamics ? { dynamics } : {}),
  };
};

/** Estabilizador próprio do pincel, validado (presets importados podem trazer lixo). */
export function brushStab(b: Brush): { mode: Stabilizer; level: number } | undefined {
  const st = b.stab;
  if (!st || !STABILIZERS.some((x) => x.id === st.mode) || typeof st.level !== "number" || !Number.isFinite(st.level)) return undefined;
  return { mode: st.mode, level: Math.max(0, Math.min(1, st.level)) };
}

export const DEFAULT_BRUSH_ID = "pen";

const OUTLINE: OutlineBrush[] = [
  {
    kind: "outline", id: "pen", label: "Caneta",
    size: 1, thinning: 0.55, simThinning: 0, smoothing: 0.45, streamline: 0.1, taper: null,
    round: true, opacity: 1, blend: "normal",
    hint: "Caneta equilibrada: pressão da mesa digitalizadora engrossa o traço; com mouse a linha é firme e de largura constante.",
  },
  {
    kind: "outline", id: "writer", label: "Escrita",
    size: 0.8, thinning: 0.3, simThinning: 0.25, smoothing: 0.6, streamline: 0.35, taper: 0.12,
    round: true, opacity: 1, blend: "normal", taperStart: 0,
    hint: "Feita para escrever com mouse ou dedo: suaviza o tremido e afina de leve com a velocidade, como letra de mão.",
  },
  {
    kind: "outline", id: "ballpoint", label: "Esferográfica",
    size: 0.9, thinning: 0.2, simThinning: 0, smoothing: 0.45, streamline: 0.15, taper: 0,
    round: true, opacity: 1, blend: "normal",
    hint: "Linha firme e quase constante, como uma esferográfica.",
  },
  {
    kind: "outline", id: "ink", label: "Nanquim",
    size: 1.1, thinning: 0.9, simThinning: 0.6, smoothing: 0.55, streamline: 0.2, taper: 0.6,
    round: true, opacity: 1, blend: "normal", minSize: 0.2,
    hint: "Pena de nanquim: grossa e fina conforme a pressão, com pontas afiladas.",
  },
  {
    kind: "outline", id: "marker", label: "Marcador",
    size: 2.2, thinning: 0, simThinning: 0, smoothing: 0.5, streamline: 0.2, taper: 0,
    round: true, opacity: 0.9, blend: "normal",
    hint: "Ponta de feltro: traço grosso, de largura constante.",
  },
  {
    kind: "outline", id: "highlighter", label: "Marca-texto",
    size: 5, thinning: 0, simThinning: 0, smoothing: 0.6, streamline: 0.3, taper: 0,
    round: false, opacity: 0.4, blend: "multiply", defaultColor: "#F2C14E", render: "ribbon",
    hint: "Translúcido e sem tapar o que está por baixo. Girar ou cruzar o próprio traço não escurece nem preenche.",
  },
  {
    kind: "outline", id: "brushpen", label: "Pincel",
    size: 1.8, thinning: 0.9, simThinning: 0.6, smoothing: 0.6, streamline: 0.3, taper: 0.7,
    round: true, opacity: 1, blend: "normal", minSize: 0.2, taperStart: 0.6,
    hint: "Caneta-pincel: bem sensível à pressão, com final longo e fino.",
  },
  {
    kind: "outline", id: "pencil", label: "Lápis",
    size: 1, thinning: 0.5, simThinning: 0.2, smoothing: 0.3, streamline: 0.1, taper: 0.3,
    round: true, opacity: 0.9, blend: "normal", minSize: 0.45, render: "dab", pressureOpacity: 0.6,
    tip: { spacing: 0.12, hardness: 0.55, flow: 0.55, jitter: 0.35 },
    hint: "Lápis granulado: carimbos macios que escurecem com a pressão e acumulam ao passar de novo.",
  },
  {
    kind: "outline", id: "airbrush", label: "Aerógrafo",
    size: 8, thinning: 0.4, simThinning: 0, smoothing: 0.4, streamline: 0.2, taper: 0,
    round: true, opacity: 1, blend: "normal", minSize: 0.5, render: "dab", pressureOpacity: 0.8,
    tip: { spacing: 0.06, hardness: 0, flow: 0.06 },
    hint: "Spray de borda macia: o fluxo baixo vai acumulando cor.",
  },
  {
    kind: "outline", id: "calligraphy", label: "Caligrafia",
    size: 2.2, thinning: 0.35, simThinning: 0, smoothing: 0.5, streamline: 0.25, taper: 0.2,
    round: true, opacity: 1, blend: "normal", minSize: 0.5, render: "dab",
    tip: { spacing: 0.05, hardness: 0.95, flow: 1, roundness: 0.22, angle: -40 },
    hint: "Pena chata a 40°: fina na diagonal e grossa na outra direção, como uma pena de caligrafia.",
  },
  {
    kind: "outline", id: "paint", label: "Pincel redondo",
    size: 3, thinning: 0.8, simThinning: 0.3, smoothing: 0.35, streamline: 0.15, taper: 0.4,
    round: true, opacity: 1, blend: "normal", minSize: 0.25, render: "dab", pressureOpacity: 0.35,
    tip: { spacing: 0.08, hardness: 0.7, flow: 0.8 },
    hint: "Pincel redondo de pintura: tamanho e opacidade pela pressão, borda levemente macia.",
  },
];

/** Ids dos brushes nativos (não podem ser removidos nem substituídos por importação). */
export const NATIVE_BRUSH_IDS: string[] = OUTLINE.map((b) => b.id);
export const isNativeBrush = (id: string): boolean => NATIVE_BRUSH_IDS.includes(id);

/** Pincéis que vêm com o app além dos de código (0.20: pincéis do Clip Studio embutidos). Não podem ser apagados. */
export function registerNativeBrush(b: Brush) {
  registerBrush(b);
  if (!NATIVE_BRUSH_IDS.includes(b.id)) NATIVE_BRUSH_IDS.push(b.id);
}

const registry = new Map<string, Brush>(OUTLINE.map((b) => [b.id, b]));
/** Ordem de exibição no painel. */
let order: string[] = OUTLINE.map((b) => b.id);

/** Brush pelo id; id desconhecido (arquivo de outra máquina, brush removido) cai na caneta. */
export const getBrush = (id: string | null | undefined): Brush => registry.get(id ?? "") ?? registry.get(DEFAULT_BRUSH_ID)!;

export const hasBrush = (id: string): boolean => registry.has(id);

export const listBrushes = (): Brush[] => order.map((id) => registry.get(id)!);

/** Registra (ou substitui) um brush. Usado por brushes importados. */
export function registerBrush(b: Brush) {
  registry.set(b.id, b);
  if (!order.includes(b.id)) order = [...order, b.id];
}

export function unregisterBrush(id: string) {
  if (NATIVE_BRUSH_IDS.includes(id)) return; // os nativos não saem
  registry.delete(id);
  order = order.filter((x) => x !== id);
}
