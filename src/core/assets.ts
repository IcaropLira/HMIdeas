// Recursos binários do documento (0.20): imagens de ponta de pincel e texturas de papel, guardadas UMA vez em
// `HirakuDoc.assets` (id → data URL) e referenciadas pelos traços. Assim o arquivo abre igual em outra máquina
// mesmo sem o pincel instalado. Puro: um registro em memória + funções sobre o documento.
import { HirakuDoc, HirakuElement, Page } from "./model";

export const ASSET_RE = /^[a-z]+:[\w.-]{1,80}$/;
const DATA_RE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
const MAX_ASSET = 2_000_000;

const registry = new Map<string, string>();
const listeners = new Set<(id: string) => void>();

export function registerAsset(id: string, dataUrl: string) {
  if (!ASSET_RE.test(id) || !DATA_RE.test(dataUrl) || dataUrl.length > MAX_ASSET) return;
  if (registry.get(id) === dataUrl) return;
  registry.set(id, dataUrl);
  for (const l of listeners) l(id);
}
export const getAsset = (id: string): string | undefined => registry.get(id);
export function onAsset(fn: (id: string) => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

/** Registra todos os recursos de um documento (ao abrir). */
export function registerDocAssets(doc: HirakuDoc) {
  for (const [id, url] of Object.entries(doc.assets ?? {})) registerAsset(id, url);
}

/** Recursos usados por um elemento (ponta de imagem e textura dos traços). */
export function assetIdsOf(e: HirakuElement): string[] {
  if (e.type !== "stroke" || !e.dyn) return [];
  const out: string[] = [];
  if (e.dyn.tip?.image) out.push(e.dyn.tip.image);
  if (e.dyn.texture?.id) out.push(e.dyn.texture.id);
  return out;
}

/** Embute no documento os recursos que páginas novas/alteradas usam e ainda não estão nele. Custo linear nas páginas mudadas. */
export function withAssets(next: HirakuDoc, prev?: HirakuDoc): HirakuDoc {
  const prevPages = new Set<Page>(prev?.pages ?? []);
  let add: Record<string, string> | null = null;
  for (const p of next.pages) {
    if (prevPages.has(p)) continue;
    for (const e of p.elements) {
      for (const id of assetIdsOf(e)) {
        if (next.assets?.[id] || add?.[id]) continue;
        const url = registry.get(id);
        if (url) (add ??= {})[id] = url;
      }
    }
  }
  return add ? { ...next, assets: { ...(next.assets ?? {}), ...add } } : next;
}

/** Saneamento (normalizeDoc): só data URLs de imagem, ids válidos, tamanho limitado. */
export function cleanAssets(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (ASSET_RE.test(k) && typeof v === "string" && v.length <= MAX_ASSET && DATA_RE.test(v)) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Tira do documento os recursos que nenhum traço usa mais (ao salvar/exportar). */
export function pruneAssets(doc: HirakuDoc): HirakuDoc {
  if (!doc.assets) return doc;
  const used = new Set<string>();
  for (const p of doc.pages) for (const e of p.elements) for (const id of assetIdsOf(e)) used.add(id);
  const keep = Object.fromEntries(Object.entries(doc.assets).filter(([k]) => used.has(k)));
  return Object.keys(keep).length === Object.keys(doc.assets).length ? doc : { ...doc, assets: Object.keys(keep).length ? keep : undefined };
}

/** Hash curto e estável (FNV-1a 32 bits) de bytes, para ids de recurso. */
export function bytesHash(b: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
