import { getAsset, registerAsset } from "./assets";
import { Brush, hasBrush, isNativeBrush, listBrushes, registerBrush, unregisterBrush } from "./brushes";
import { LAYER_BLENDS } from "./model";

export const BRUSH_PRESET_FORMAT = "hmideas-brush";
export const BRUSH_PACK_FORMAT = "hmideas-brush-pack";
export const BRUSH_PRESET_VERSION = 1;
export const CUSTOM_BRUSH_STORAGE_KEY = "hmideas.custom-brushes.v1";

export interface BrushPack {
  format: typeof BRUSH_PACK_FORMAT;
  version: typeof BRUSH_PRESET_VERSION;
  brushes: Brush[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isUnit = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const isPositive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 100;
const isColor = (v: unknown): v is string => typeof v === "string" && /^#[\da-f]{6}$/i.test(v);

/** Valida um preset sem confiar no JSON importado. Rejeita tipos e valores fora da faixa. */
export function isBrushPreset(value: unknown): value is Brush {
  if (!isRecord(value)) return false;
  return value.kind === "outline" &&
    typeof value.id === "string" && /^[a-z0-9][a-z0-9_-]{0,47}$/i.test(value.id) &&
    typeof value.label === "string" && value.label.trim().length > 0 && value.label.length <= 48 &&
    isPositive(value.size) && isUnit(value.thinning) && isUnit(value.simThinning) &&
    isUnit(value.smoothing) && isUnit(value.streamline) &&
    (value.taper === null || isUnit(value.taper)) && typeof value.round === "boolean" &&
    isUnit(value.opacity) && typeof value.blend === "string" && LAYER_BLENDS.some((b) => b.id === value.blend) &&
    (value.defaultColor === undefined || isColor(value.defaultColor)) &&
    typeof value.hint === "string" && value.hint.length <= 240 &&
    // campos opcionais (presets v1 mais antigos não os têm; completam com os padrões)
    (value.minSize === undefined || isUnit(value.minSize)) &&
    (value.taperStart === undefined || isUnit(value.taperStart)) &&
    (value.pressureCurve === undefined || (typeof value.pressureCurve === "number" && Number.isFinite(value.pressureCurve) && value.pressureCurve >= 0.2 && value.pressureCurve <= 5)) &&
    // 0.17: ponta (fita/carimbos) — a ponta é saneada de novo ao usar (cleanTip)
    (value.render === undefined || value.render === "auto" || value.render === "ribbon" || value.render === "dab") &&
    (value.tip === undefined || isRecord(value.tip)) &&
    (value.pressureOpacity === undefined || isUnit(value.pressureOpacity)) &&
    // 0.20: textura de papel e grupo (pincéis do Clip Studio)
    (value.texture === undefined || (isRecord(value.texture) && typeof value.texture.id === "string")) &&
    (value.group === undefined || (typeof value.group === "string" && value.group.length <= 40)) &&
    // 0.32: busca e ferramenta própria (borracha, desfocar, esfumar)
    (value.tags === undefined || (typeof value.tags === "string" && value.tags.length <= 200)) &&
    (value.use === undefined || value.use === "eraser" || value.use === "blur" || value.use === "smudge");
}

/** Aceita um preset único ou um pacote JSON exportado pelo HMIdeas. */
export function parseBrushPack(text: string): Brush[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("O arquivo não é um JSON válido.");
  }
  if (!isRecord(data) || data.version !== BRUSH_PRESET_VERSION) {
    throw new Error("Versão de preset não suportada. Esperado HMIdeas Brush v1.");
  }
  const brushes: unknown[] = data.format === BRUSH_PRESET_FORMAT
    ? [data.brush]
    : data.format === BRUSH_PACK_FORMAT && Array.isArray(data.brushes)
      ? data.brushes
      : [];
  if (!brushes.length || brushes.length > 100 || !brushes.every(isBrushPreset)) {
    throw new Error("Preset inválido. Importe um arquivo .json exportado pelo HMIdeas.");
  }
  return (brushes as Brush[]).map((b) => ({ ...b, defaultColor: b.defaultColor?.toUpperCase() }));
}

export function serializeBrushPreset(brush: Brush): string {
  return JSON.stringify({ format: BRUSH_PRESET_FORMAT, version: BRUSH_PRESET_VERSION, brush }, null, 2) + "\n";
}

export function serializeBrushPack(brushes: Brush[]): string {
  return JSON.stringify({ format: BRUSH_PACK_FORMAT, version: BRUSH_PRESET_VERSION, brushes }, null, 2) + "\n";
}

/** Carrega os presets locais, ignorando entradas corrompidas e IDs nativos. */
export function loadCustomBrushes(raw: string | null): Brush[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(isBrushPreset).filter((b) => !isNativeBrush(b.id));
  } catch {
    return [];
  }
}

/** Registra cópias com IDs próprios; um arquivo importado nunca substitui pincéis nativos. */
export function importBrushes(incoming: Brush[], existing: Brush[]): Brush[] {
  const known = new Set(existing.map((b) => b.id));
  const added: Brush[] = [];
  for (const source of incoming) {
    const base = source.id.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 38) || "brush";
    let id = base;
    let suffix = 2;
    while (known.has(id) || hasBrush(id)) id = `${base.slice(0, 38)}-${suffix++}`;
    known.add(id);
    const brush = { ...source, id, label: source.label.trim().slice(0, 48), hint: source.hint.slice(0, 240) };
    registerBrush(brush);
    added.push(brush);
  }
  return added;
}

/** Os pincéis do usuário (tudo que não é nativo), na ordem do painel. */
export const customBrushes = (): Brush[] => listBrushes().filter((b) => !isNativeBrush(b.id));

/** Grava os pincéis do usuário no armazenamento local (preferência do app, não faz parte do documento). */
export function saveCustomBrushes() {
  try {
    window.localStorage.setItem(CUSTOM_BRUSH_STORAGE_KEY, JSON.stringify(customBrushes()));
  } catch {
    /* armazenamento indisponível (modo privado, cota): os pincéis valem só nesta sessão */
  }
}

let loaded = false;
/** Carrega os pincéis do usuário UMA vez, na partida do app (antes disso, um brush salvo cairia na caneta). */
export function initCustomBrushes() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = loadCustomBrushes(window.localStorage.getItem(CUSTOM_BRUSH_STORAGE_KEY));
    for (const b of saved) if (!hasBrush(b.id)) registerBrush(b);
  } catch {
    /* sem armazenamento: só os nativos */
  }
}

/** Cópia editável de um brush (id novo e único). */
export function duplicateBrush(source: Brush): Brush {
  let n = 1;
  while (hasBrush(`custom-${n}`)) n++;
  const base = source.label.replace(/ \(meu( \d+)?\)$/, "");
  const label = `${base} (meu${n > 1 ? ` ${n}` : ""})`.slice(0, 48);
  const copy: Brush = { ...source, id: `custom-${n}`, label };
  registerBrush(copy);
  return copy;
}

export function deleteCustomBrush(id: string) {
  if (!isNativeBrush(id)) unregisterBrush(id);
}

// ---------- imagens dos pincéis importados (0.20) ----------
export const BRUSH_ASSETS_KEY = "hm-ideas:brush-assets-v1";

/** Ids de recurso que um pincel usa (ponta de imagem e textura). */
export const brushAssetIds = (b: Brush): string[] => [b.tip?.image, b.texture?.id].filter((x): x is string => !!x);

/** Guarda as imagens dos pincéis do usuário (só as que algum pincel do usuário ainda usa). */
export function saveBrushAssets() {
  try {
    const out: Record<string, string> = {};
    for (const b of customBrushes()) for (const id of brushAssetIds(b)) { const u = getAsset(id); if (u) out[id] = u; }
    window.localStorage.setItem(BRUSH_ASSETS_KEY, JSON.stringify(out));
  } catch { /* cota cheia: as imagens valem só nesta sessão (os traços já feitos guardam as suas no documento) */ }
}

export function initBrushAssets() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(BRUSH_ASSETS_KEY) || "{}");
    if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw)) if (typeof v === "string") registerAsset(k, v);
  } catch { /* nada salvo */ }
}
