// Desempenho (0.34): modos prontos e ajustes finos de quanto trabalho o app faz para desenhar a tela.
// `perf` é o objeto que o renderer e o resto do app leem sem passar pelo React (sempre igual ao estado de `usePerf`).
import { create } from "zustand";

export type PerfMode = "balanced" | "max" | "quality" | "battery" | "custom";
export type ResCap = "native" | 2 | 1.5 | 1;

export interface PerfSettings {
  mode: PerfMode;
  /** Resolução do quadro: "native" = a da tela; número = no máximo isto × (telas de alta densidade custam 4× mais pixels em 2×). */
  resolution: ResCap;
  /** Bordas suavizadas pela placa de vídeo (multiamostra). Só muda ao reabrir o app. */
  antialias: boolean;
  /** Quadros por segundo no máximo (0 = o que a tela der). */
  fpsCap: 0 | 60 | 30;
  /** Foto da página ao encostar a caneta copiada dentro da placa de vídeo (desligado = cópia pela memória, mais lenta). */
  gpuFreeze: boolean;
  /** Previsão do próximo ponto da caneta (traço mais "colado" na ponta). */
  prediction: boolean;
  /** Sombras, desfoques e transições da interface. */
  effects: boolean;
  /** Miniaturas das páginas atualizam a cada traço (desligado = depois de uma pausa). */
  liveThumbs: boolean;
  /** Medidor de quadros por segundo no canto da tela. */
  showFps: boolean;
}

export const PERF_KEY = "hm-ideas:perf-v1";

export const PRESETS: Record<Exclude<PerfMode, "custom">, Omit<PerfSettings, "mode" | "showFps">> = {
  balanced: { resolution: 2, antialias: true, fpsCap: 0, gpuFreeze: true, prediction: true, effects: true, liveThumbs: true },
  max: { resolution: 1, antialias: false, fpsCap: 0, gpuFreeze: true, prediction: true, effects: false, liveThumbs: false },
  quality: { resolution: "native", antialias: true, fpsCap: 0, gpuFreeze: true, prediction: true, effects: true, liveThumbs: true },
  battery: { resolution: 1, antialias: false, fpsCap: 30, gpuFreeze: true, prediction: false, effects: false, liveThumbs: false },
};
export const MODE_INFO: { id: Exclude<PerfMode, "custom">; label: string; hint: string }[] = [
  { id: "balanced", label: "Equilibrado", hint: "Bonito e fluido na maioria dos computadores." },
  { id: "max", label: "Máximo desempenho", hint: "Menos pixels e sem efeitos: o mais leve para desenhar." },
  { id: "quality", label: "Qualidade máxima", hint: "Resolução total da tela, para máquinas fortes." },
  { id: "battery", label: "Economia de bateria", hint: "30 quadros por segundo e sem efeitos." },
];

export const DEFAULT_PERF: PerfSettings = { mode: "balanced", ...PRESETS.balanced, showFps: false };

const RES: ResCap[] = ["native", 2, 1.5, 1];
/** Aceita qualquer coisa (JSON velho/corrompido) e devolve ajustes válidos. */
export function cleanPerf(raw: unknown): PerfSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<PerfSettings>;
  const d = DEFAULT_PERF;
  const b = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
  return {
    mode: (["balanced", "max", "quality", "battery", "custom"] as PerfMode[]).includes(r.mode as PerfMode) ? (r.mode as PerfMode) : d.mode,
    resolution: RES.includes(r.resolution as ResCap) ? (r.resolution as ResCap) : d.resolution,
    antialias: b(r.antialias, d.antialias),
    fpsCap: r.fpsCap === 30 || r.fpsCap === 60 || r.fpsCap === 0 ? r.fpsCap : d.fpsCap,
    gpuFreeze: b(r.gpuFreeze, d.gpuFreeze),
    prediction: b(r.prediction, d.prediction),
    effects: b(r.effects, d.effects),
    liveThumbs: b(r.liveThumbs, d.liveThumbs),
    showFps: b(r.showFps, d.showFps),
  };
}

/** Aplica um modo pronto (mantém o medidor como está). */
export const withMode = (s: PerfSettings, mode: Exclude<PerfMode, "custom">): PerfSettings => ({ ...s, ...PRESETS[mode], mode });

/** Um ajuste fino: se o resultado bater com um modo pronto, fica nele; senão vira "Personalizado". */
export function withPatch(s: PerfSettings, p: Partial<Omit<PerfSettings, "mode">>): PerfSettings {
  const next = { ...s, ...p };
  const match = (Object.keys(PRESETS) as Exclude<PerfMode, "custom">[]).find((m) => (Object.keys(PRESETS[m]) as (keyof typeof PRESETS.balanced)[]).every((k) => PRESETS[m][k] === next[k]));
  return { ...next, mode: match ?? "custom" };
}

/** Resolução efetiva do quadro para uma tela com esta densidade. */
export function renderResolution(cap: ResCap, dpr: number): number {
  const d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return cap === "native" ? d : Math.min(d, cap);
}

const load = (): PerfSettings => { try { return cleanPerf(JSON.parse(localStorage.getItem(PERF_KEY) || "null")); } catch { return DEFAULT_PERF; } };

/** Cópia viva dos ajustes para quem lê a cada quadro (renderer, entrada da caneta). */
export const perf: PerfSettings = { ...(typeof localStorage === "undefined" ? DEFAULT_PERF : load()) };
/** O antisserrilhado com que o app ABRIU (mudar só vale ao reabrir). */
export const bootAntialias = perf.antialias;

interface PerfState extends PerfSettings {
  setMode: (m: Exclude<PerfMode, "custom">) => void;
  patch: (p: Partial<Omit<PerfSettings, "mode">>) => void;
}

const listeners = new Set<(s: PerfSettings) => void>();
/** Avisa quando os ajustes mudam (o renderer troca a resolução na hora). */
export const onPerfChange = (fn: (s: PerfSettings) => void) => { listeners.add(fn); return () => listeners.delete(fn); };

export const usePerf = create<PerfState>((set, get) => {
  const apply = (next: PerfSettings) => {
    Object.assign(perf, next);
    set(next);
    try { localStorage.setItem(PERF_KEY, JSON.stringify(next)); } catch { /* sem armazenamento */ }
    applyPerfClasses(next);
    for (const fn of listeners) fn(next);
  };
  const pick = (): PerfSettings => { const { setMode: _a, patch: _b, ...rest } = get(); return rest; };
  return {
    ...perf,
    setMode: (m) => apply(withMode(pick(), m)),
    patch: (p) => apply(withPatch(pick(), p)),
  };
});

/** Classes no `<html>` (efeitos da interface). Chamar uma vez na partida. */
export function applyPerfClasses(s: PerfSettings = perf) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("perf-lite", !s.effects);
}
