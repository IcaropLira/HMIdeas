// Traços-borracha órfãos (0.34). A borracha de pincel grava um traço que só apaga o que está EMBAIXO dele na mesma camada.
// Quando o que estava embaixo some (apagado com "Traço inteiro", excluído, movido para outra camada), o traço-borracha fica
// sozinho: não apaga nada, ocupa o arquivo e obriga a camada a ser desenhada à parte. Aqui ele é retirado do documento.
import type { HirakuElement, ID, Page } from "./model";
import { elementBounds } from "./selection";
import { layerIdOf } from "./layers";

type Box = { minX: number; minY: number; maxX: number; maxY: number };
const cache = new WeakMap<HirakuElement, Box>();
const boxOf = (e: HirakuElement): Box => {
  let b = cache.get(e);
  if (!b) { b = elementBounds(e); cache.set(e, b); }
  return b;
};
const hit = (a: Box, b: Box) => a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
const isEraser = (e: HirakuElement) => e.type === "stroke" && !!e.dyn?.erase;

/** Ids dos traços-borracha que não cruzam nenhum elemento comum (não-borracha) abaixo deles na mesma camada. */
export function orphanErasers(page: Page): Set<ID> {
  const out = new Set<ID>();
  const els = page.elements;
  if (!els.some(isEraser)) return out;
  // elementos comuns já vistos, por camada (a ordem da lista é a ordem de empilhamento)
  const below = new Map<ID, HirakuElement[]>();
  for (const e of els) {
    const layer = layerIdOf(page, e);
    if (isEraser(e)) {
      const list = below.get(layer);
      const b = boxOf(e);
      if (!list || !list.some((x) => hit(boxOf(x), b))) out.add(e.id);
    } else {
      let list = below.get(layer);
      if (!list) below.set(layer, (list = []));
      list.push(e);
    }
  }
  return out;
}

/** A mesma página sem os traços-borracha órfãos (o MESMO objeto se não havia nenhum). */
export function pruneOrphanErasers(page: Page): Page {
  const dead = orphanErasers(page);
  return dead.size ? { ...page, elements: page.elements.filter((e) => !dead.has(e.id)) } : page;
}
