// Pastas de camadas (0.24), puro. As camadas de uma pasta ficam JUNTAS na pilha (`page.layers`, de baixo para cima);
// a pasta soma visibilidade, trava e opacidade às das camadas (`effectiveLayers`), que é o que o desenho e a interação usam.
import { ID, Layer, LayerFolder, Page, newId } from "./model";

const cache = new WeakMap<Page, Layer[]>();
/** Camadas como valem de fato: pasta oculta esconde, pasta travada trava, opacidade da pasta multiplica. */
export function effectiveLayers(page: Page): Layer[] {
  const hit = cache.get(page);
  if (hit) return hit;
  const fs = page.layerFolders;
  let out = page.layers ?? [];
  if (fs?.length && page.layers) {
    const by = new Map(fs.map((f) => [f.id, f]));
    out = page.layers.map((l) => {
      const f = l.folder ? by.get(l.folder) : undefined;
      if (!f || (f.visible && !f.locked && f.opacity >= 1)) return l;
      return { ...l, visible: l.visible && f.visible, locked: l.locked || f.locked, opacity: l.opacity * f.opacity };
    });
  }
  cache.set(page, out);
  return out;
}

/** Deixa as camadas de cada pasta juntas (ao lado da camada mais alta da pasta), sem mudar a ordem entre elas. */
export function groupFolders(layers: Layer[]): Layer[] {
  const out: Layer[] = [];
  const placed = new Set<string>();
  // percorre de cima para baixo: a primeira camada vista de uma pasta "puxa" as outras para logo abaixo dela
  const top = [...layers].reverse();
  for (const l of top) {
    if (placed.has(l.id)) continue;
    if (!l.folder) { out.push(l); placed.add(l.id); continue; }
    for (const m of top) if (m.folder === l.folder && !placed.has(m.id)) { out.push(m); placed.add(m.id); }
  }
  return out.reverse();
}

const nextFolderName = (page: Page) => {
  const used = new Set((page.layerFolders ?? []).map((f) => f.name));
  let n = (page.layerFolders?.length ?? 0) + 1;
  while (used.has(`Pasta ${n}`)) n++;
  return `Pasta ${n}`;
};

/** Nova pasta com as camadas `ids` (normalmente a ativa). Camadas que estavam em outra pasta mudam para a nova. */
export function addFolder(page: Page, ids: ID[]): { page: Page; id: ID } {
  const f: LayerFolder = { id: newId(), name: nextFolderName(page), visible: true, locked: false, opacity: 1, open: true };
  const set = new Set(ids);
  const layers = groupFolders(page.layers.map((l) => (set.has(l.id) ? { ...l, folder: f.id } : l)));
  return { page: prune({ ...page, layers, layerFolders: [...(page.layerFolders ?? []), f] }), id: f.id };
}

/** Põe a camada numa pasta (ou tira, com null). A camada vai para o topo da pasta. */
export function setFolder(page: Page, layerId: ID, folder: ID | null): Page {
  const l = page.layers.find((x) => x.id === layerId);
  if (!l || (l.folder ?? null) === folder) return page;
  const rest = page.layers.filter((x) => x.id !== layerId);
  const moved: Layer = folder ? { ...l, folder } : (({ folder: _f, ...r }) => r)(l);
  let i = rest.length;
  if (folder) {
    const last = rest.map((x) => x.folder).lastIndexOf(folder);
    if (last >= 0) i = last + 1;
  } else {
    // saindo da pasta: fica logo acima dela
    const last = rest.map((x) => x.folder).lastIndexOf(l.folder);
    if (last >= 0) i = last + 1;
  }
  rest.splice(i, 0, moved);
  return prune({ ...page, layers: groupFolders(rest) });
}

export function patchFolder(page: Page, id: ID, patch: Partial<Omit<LayerFolder, "id">>): Page {
  return { ...page, layerFolders: (page.layerFolders ?? []).map((f) => (f.id === id ? { ...f, ...patch, name: (patch.name ?? f.name).trim().slice(0, 60) || f.name } : f)) };
}

/** Desfaz a pasta: as camadas ficam (fora dela) ou são apagadas junto (`withLayers`; nunca apaga a última camada). */
export function removeFolder(page: Page, id: ID, withLayers = false): Page {
  const inside = new Set(page.layers.filter((l) => l.folder === id).map((l) => l.id));
  let layers = page.layers;
  let elements = page.elements;
  if (withLayers && inside.size < page.layers.length) {
    layers = page.layers.filter((l) => !inside.has(l.id));
    const first = page.layers[0]?.id;
    elements = page.elements.filter((e) => !inside.has(e.layerId && page.layers.some((l) => l.id === e.layerId) ? e.layerId : first ?? ""));
  } else layers = page.layers.map((l) => (l.folder === id ? (({ folder: _f, ...r }) => r)(l) : l));
  return prune({ ...page, layers, elements });
}

/** Sobe/desce a pasta inteira (passa por cima/baixo da próxima unidade: camada solta ou outra pasta). */
export function moveFolder(page: Page, id: ID, dir: 1 | -1): Page {
  const L = page.layers;
  const idx = L.map((l, i) => (l.folder === id ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return page;
  const lo = idx[0], hi = idx[idx.length - 1];
  const block = L.slice(lo, hi + 1);
  const rest = [...L.slice(0, lo), ...L.slice(hi + 1)];
  // vizinho (unidade inteira) na direção
  let at = lo;
  if (dir > 0) {
    if (hi + 1 >= L.length) return page;
    const n = L[hi + 1];
    let end = hi + 1;
    if (n.folder) while (end + 1 < L.length && L[end + 1].folder === n.folder) end++;
    at = lo + (end - hi);
  } else {
    if (lo - 1 < 0) return page;
    const n = L[lo - 1];
    let start = lo - 1;
    if (n.folder) while (start - 1 >= 0 && L[start - 1].folder === n.folder) start--;
    at = start;
  }
  rest.splice(at, 0, ...block);
  return { ...page, layers: rest };
}

/** Tira pastas sem camadas. */
function prune(page: Page): Page {
  const used = new Set(page.layers.map((l) => l.folder).filter(Boolean));
  const fs = (page.layerFolders ?? []).filter((f) => used.has(f.id));
  const out: Page = { ...page, layerFolders: fs };
  if (!fs.length) delete out.layerFolders;
  return out;
}

export type LayerRow = { kind: "folder"; folder: LayerFolder; count: number } | { kind: "layer"; layer: Layer; depth: number };
/** Linhas da lista (de cima para baixo): cabeçalho da pasta antes das camadas dela; pasta fechada esconde as camadas. */
export function layerRows(page: Page, layers: Layer[] = page.layers): LayerRow[] {
  const by = new Map((page.layerFolders ?? []).map((f) => [f.id, f]));
  const out: LayerRow[] = [];
  const opened = new Set<string>();
  for (const l of [...layers].reverse()) {
    const f = l.folder ? by.get(l.folder) : undefined;
    if (f && !opened.has(f.id)) {
      opened.add(f.id);
      out.push({ kind: "folder", folder: f, count: page.layers.filter((x) => x.folder === f.id).length });
    }
    if (f && !f.open) continue;
    out.push({ kind: "layer", layer: l, depth: f ? 1 : 0 });
  }
  return out;
}

/** Soltar uma camada sobre outra na lista: entra na mesma pasta dela e fica logo acima. */
export function dropLayerOn(page: Page, id: ID, target: ID): Page {
  const t = page.layers.find((l) => l.id === target), l = page.layers.find((x) => x.id === id);
  if (!t || !l || id === target) return page;
  const moved: Layer = t.folder ? { ...l, folder: t.folder } : (({ folder: _f, ...r }) => r)(l);
  const rest = page.layers.filter((x) => x.id !== id);
  rest.splice(rest.indexOf(t) + 1, 0, moved);
  return prune({ ...page, layers: groupFolders(rest) });
}
