// Texturas dos recursos do documento (0.20): pontas de pincel de imagem e texturas de papel.
// A imagem original (preto/cinza sobre transparente, como no Clip Studio) vira BRANCO + alfa, para o Pixi tingir com
// a cor do traço. Decodifica uma vez por id (assíncrono); quem desenha antes disso usa a ponta redonda e é avisado
// (`onTextureReady`) para redesenhar.
import { Texture } from "pixi.js";
import { getAsset, onAsset } from "../core/assets";
import { Kind, toMask } from "./tipMask";
import { genTextureImage, isGenTexture } from "./tipShapes";

const cache = new Map<string, Texture | "loading" | "failed">();
const ready = new Set<() => void>();

export function onTextureReady(fn: () => void): () => void { ready.add(fn); return () => ready.delete(fn); }

// recurso chegou depois (documento aberto, pincel importado): tenta de novo quem falhou por falta dele
onAsset((id) => { for (const k of ["tip", "texture"]) for (const key of [`${k}|${id}`, `${k}|${id}|inv`]) if (cache.get(key) === "failed") cache.delete(key); });

/** Textura pronta ou null (e começa a carregar). */
export function assetTexture(id: string, kind: Kind, invert = false): Texture | null {
  const key = invert ? `${kind}|${id}|inv` : `${kind}|${id}`;
  const c = cache.get(key);
  if (c instanceof Texture) return c;
  if (c) return null;
  if (isGenTexture(id)) {
    // textura pronta (gerada aqui mesmo): síncrona
    const g = genTextureImage(id);
    if (!g) { cache.set(key, "failed"); return null; }
    const t = Texture.from(toMask(g, kind, invert));
    t.source.addressMode = "repeat";
    cache.set(key, t);
    return t;
  }
  const url = getAsset(id);
  if (!url) { cache.set(key, "failed"); return null; }
  cache.set(key, "loading");
  const img = new Image();
  img.onload = () => {
    try {
      cache.set(key, Texture.from(toMask(img, kind, invert)));
      for (const f of ready) f();
    } catch { cache.set(key, "failed"); }
  };
  img.onerror = () => cache.set(key, "failed");
  img.src = url;
  return null;
}


/** Canvas da máscara de uma textura já carregada (contorno da ponta para o cursor). */
export function assetMaskCanvas(id: string, kind: Kind): HTMLCanvasElement | null {
  const t = assetTexture(id, kind);
  const r = t?.source.resource as unknown;
  return r instanceof HTMLCanvasElement ? r : null;
}
