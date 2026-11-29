// Biblioteca de pincéis com pastas (0.30): como os grupos de subferramenta do programa de pintura e as pastas de pincel
// do editor de fotos. Cada pasta tem nome, ícone e a lista ORDENADA dos pincéis dela; um pincel fica em uma pasta só.
// Preferência do app (localStorage), nunca parte do documento. As funções de edição são puras e devolvem uma biblioteca
// nova; `reconcile` encaixa os pincéis que ainda não têm pasta (nativos novos, importados) e tira os que sumiram.
import { create } from "zustand";
import { PACK_SEED } from "./brushPack";

export type FolderIcon = "pen" | "pencil" | "brush" | "air" | "ink" | "texture" | "marker" | "star" | "folder" | "import" | "round" | "palette" | "blend" | "leaf" | "sparkle";

export const FOLDER_ICONS: FolderIcon[] = ["folder", "pen", "pencil", "brush", "ink", "marker", "air", "texture", "round", "palette", "blend", "leaf", "sparkle", "star", "import"];

export interface BrushFolder {
  id: string;
  name: string;
  icon: FolderIcon;
  /** Ids dos pincéis, na ordem da lista. */
  brushes: string[];
  /** Aberta na lista do painel Pincéis. */
  open: boolean;
}

export interface BrushLibrary {
  version: 1;
  folders: BrushFolder[];
  /** Pasta mostrada no painel Subferramenta. */
  active: string;
}

/** O mínimo que a biblioteca precisa saber de um pincel. */
export interface BrushRef { id: string; group?: string }

/** Pastas que vêm com o app e onde cada pincel nativo começa. */
const SEED: { id: string; name: string; icon: FolderIcon; brushes: string[] }[] = [
  { id: "canetas", name: "Canetas", icon: "pen", brushes: ["pen", "writer", "ballpoint", "ink", "calligraphy"] },
  { id: "lapis", name: "Lápis", icon: "pencil", brushes: ["pencil", "csp-lapis-de-rascunho"] },
  { id: "marcadores", name: "Marcadores", icon: "marker", brushes: ["marker", "highlighter"] },
  { id: "pinceis", name: "Pincéis", icon: "brush", brushes: ["brushpen", "paint", "csp-redondissimo", "csp-fofao", "csp-d-borrah"] },
  { id: "texturas", name: "Texturas", icon: "texture", brushes: ["csp-quadrado-v2", "csp-chalky-square-classico", "csp-pingos", "csp-pontinhos"] },
  { id: "aerografo", name: "Aerógrafo", icon: "air", brushes: ["airbrush"] },
  // 0.32: pack de pincéis de pintura (core/brushPack.ts)
  ...PACK_SEED.map((f) => ({ ...f, brushes: [...f.brushes] })),
];

const IMPORTED = "Importados";

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "pasta";

function uniqueId(lib: BrushLibrary, base: string): string {
  const b = slug(base);
  let id = b, n = 2;
  while (lib.folders.some((f) => f.id === id)) id = `${b}-${n++}`;
  return id;
}

export function defaultLibrary(brushes: BrushRef[] = []): BrushLibrary {
  const lib: BrushLibrary = { version: 1, folders: SEED.map((s) => ({ ...s, brushes: [...s.brushes], open: true })), active: "canetas" };
  return reconcile(lib, brushes);
}

/** Pasta de um pincel (ou null se ele ainda não tem). */
export const folderOf = (lib: BrushLibrary, brushId: string): BrushFolder | null => lib.folders.find((f) => f.brushes.includes(brushId)) ?? null;

/**
 * Encaixa cada pincel existente numa pasta e tira da biblioteca os que não existem mais. Pincel sem pasta vai para a
 * pasta com o nome do `group` dele (criada se preciso), ou para a pasta-semente dele, ou para "Pincéis".
 */
export function reconcile(lib: BrushLibrary, brushes: BrushRef[]): BrushLibrary {
  if (!brushes.length) return lib;
  const known = new Set(brushes.map((b) => b.id));
  let folders = lib.folders.map((f) => ({ ...f, brushes: f.brushes.filter((id) => known.has(id)) }));
  const placed = new Set(folders.flatMap((f) => f.brushes));
  for (const b of brushes) {
    if (placed.has(b.id)) continue;
    const seed = SEED.find((s) => s.brushes.includes(b.id));
    const groupName = b.group === "Importados (.sut)" || b.group === "Clip Studio (importados)" ? IMPORTED : b.group === "Painting" ? undefined : b.group;
    let target = seed ? folders.find((f) => f.id === seed.id) : undefined;
    // pasta-semente que a biblioteca salva ainda não tem (pincéis novos de uma versão nova): cria no fim
    if (seed && !target && !folders.some((f) => f.name.toLowerCase() === seed.name.toLowerCase())) {
      const nf: BrushFolder = { id: uniqueId({ ...lib, folders }, seed.id), name: seed.name, icon: seed.icon, brushes: [], open: true };
      folders = [...folders, nf];
      target = nf;
    }
    if (!target && groupName) target = folders.find((f) => f.name.toLowerCase() === groupName.toLowerCase());
    if (!target && groupName) {
      const nf: BrushFolder = { id: uniqueId({ ...lib, folders }, groupName), name: groupName.slice(0, 32), icon: groupName === IMPORTED ? "import" : "folder", brushes: [], open: true };
      folders = [...folders, nf];
      target = nf;
    }
    if (!target) target = folders.find((f) => f.id === "pinceis") ?? folders[0];
    if (!target) {
      const nf: BrushFolder = { id: "pinceis", name: "Pincéis", icon: "brush", brushes: [], open: true };
      folders = [nf];
      target = nf;
    }
    const t = target;
    folders = folders.map((f) => (f.id === t.id ? { ...f, brushes: [...f.brushes, b.id] } : f));
    placed.add(b.id);
  }
  const active = folders.some((f) => f.id === lib.active) ? lib.active : folders[0]?.id ?? "";
  return { ...lib, folders, active };
}

export function addFolder(lib: BrushLibrary, name: string, icon: FolderIcon = "folder", at = lib.folders.length): { lib: BrushLibrary; id: string } {
  const clean = name.trim().slice(0, 32) || "Nova pasta";
  const id = uniqueId(lib, clean);
  const folders = [...lib.folders];
  folders.splice(Math.max(0, Math.min(at, folders.length)), 0, { id, name: clean, icon, brushes: [], open: true });
  return { lib: { ...lib, folders }, id };
}

export const renameFolder = (lib: BrushLibrary, id: string, name: string): BrushLibrary =>
  name.trim() ? { ...lib, folders: lib.folders.map((f) => (f.id === id ? { ...f, name: name.trim().slice(0, 32) } : f)) } : lib;

export const setFolderIcon = (lib: BrushLibrary, id: string, icon: FolderIcon): BrushLibrary =>
  ({ ...lib, folders: lib.folders.map((f) => (f.id === id ? { ...f, icon } : f)) });

export const toggleFolder = (lib: BrushLibrary, id: string, open?: boolean): BrushLibrary =>
  ({ ...lib, folders: lib.folders.map((f) => (f.id === id ? { ...f, open: open ?? !f.open } : f)) });

export const setActiveFolder = (lib: BrushLibrary, id: string): BrushLibrary => (lib.folders.some((f) => f.id === id) ? { ...lib, active: id } : lib);

/**
 * Apaga a pasta. Os pincéis dela vão para `moveTo` (ou para a pasta vizinha) — os pincéis em si não são apagados aqui.
 * A última pasta não sai.
 */
export function removeFolder(lib: BrushLibrary, id: string, moveTo?: string): BrushLibrary {
  const i = lib.folders.findIndex((f) => f.id === id);
  if (i < 0 || lib.folders.length < 2) return lib;
  const gone = lib.folders[i];
  const rest = lib.folders.filter((f) => f.id !== id);
  const dest = rest.find((f) => f.id === moveTo) ?? rest[Math.max(0, i - 1)];
  const folders = rest.map((f) => (f.id === dest.id ? { ...f, brushes: [...f.brushes, ...gone.brushes] } : f));
  return { ...lib, folders, active: lib.active === id ? dest.id : lib.active };
}

/** Move um pincel para a pasta `folderId`, na posição `index` (fim por padrão). */
export function moveBrush(lib: BrushLibrary, brushId: string, folderId: string, index?: number): BrushLibrary {
  if (!lib.folders.some((f) => f.id === folderId)) return lib;
  const from = folderOf(lib, brushId);
  let fromIndex = -1;
  if (from) fromIndex = from.brushes.indexOf(brushId);
  const folders = lib.folders.map((f) => ({ ...f, brushes: f.brushes.filter((b) => b !== brushId) }));
  return {
    ...lib,
    folders: folders.map((f) => {
      if (f.id !== folderId) return f;
      const list = [...f.brushes];
      let at = index ?? list.length;
      if (from?.id === folderId && fromIndex >= 0 && fromIndex < at) at -= 1; // a posição contava com ele ainda na lista
      list.splice(Math.max(0, Math.min(at, list.length)), 0, brushId);
      return { ...f, brushes: list };
    }),
  };
}

/** Reordena as pastas. */
export function moveFolder(lib: BrushLibrary, id: string, index: number): BrushLibrary {
  const i = lib.folders.findIndex((f) => f.id === id);
  if (i < 0) return lib;
  const folders = [...lib.folders];
  const [f] = folders.splice(i, 1);
  folders.splice(Math.max(0, Math.min(index > i ? index - 1 : index, folders.length)), 0, f);
  return { ...lib, folders };
}

/** Coloca um pincel novo logo depois de outro (duplicar), na mesma pasta. */
export function placeAfter(lib: BrushLibrary, brushId: string, afterId: string): BrushLibrary {
  const f = folderOf(lib, afterId);
  if (!f) return lib;
  return moveBrush(lib, brushId, f.id, f.brushes.indexOf(afterId) + 1);
}

/** Aceita qualquer JSON e devolve uma biblioteca válida (ou null se não der para aproveitar nada). */
export function cleanLibrary(raw: unknown): BrushLibrary | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.folders)) return null;
  const seenF = new Set<string>(), seenB = new Set<string>();
  const folders: BrushFolder[] = [];
  for (const x of r.folders.slice(0, 200)) {
    if (!x || typeof x !== "object") continue;
    const f = x as Record<string, unknown>;
    const id = typeof f.id === "string" && f.id ? f.id.slice(0, 40) : "";
    if (!id || seenF.has(id)) continue;
    seenF.add(id);
    const brushes = (Array.isArray(f.brushes) ? f.brushes : []).filter((b): b is string => typeof b === "string" && !seenB.has(b) && (seenB.add(b), true));
    folders.push({
      id,
      name: typeof f.name === "string" && f.name.trim() ? f.name.trim().slice(0, 32) : "Pasta",
      icon: FOLDER_ICONS.includes(f.icon as FolderIcon) ? (f.icon as FolderIcon) : "folder",
      brushes,
      open: f.open !== false,
    });
  }
  if (!folders.length) return null;
  const active = typeof r.active === "string" && folders.some((f) => f.id === r.active) ? r.active : folders[0].id;
  return { version: 1, folders, active };
}

// ---------------- estado (preferência local) ----------------

export const BRUSH_LIBRARY_KEY = "hm-ideas:brush-library-v1";

interface LibState {
  lib: BrushLibrary;
  /** Sobe a cada mudança nos pincéis (editar no estúdio, importar…), para os painéis se redesenharem. */
  rev: number;
  update: (fn: (l: BrushLibrary) => BrushLibrary) => void;
  /** Encaixa os pincéis registrados (chame depois de importar, duplicar ou apagar). */
  sync: (brushes: BrushRef[]) => void;
  bump: () => void;
}

function load(): BrushLibrary {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(BRUSH_LIBRARY_KEY) : null;
    return (raw && cleanLibrary(JSON.parse(raw))) || defaultLibrary();
  } catch {
    return defaultLibrary();
  }
}

function save(lib: BrushLibrary) {
  try { localStorage.setItem(BRUSH_LIBRARY_KEY, JSON.stringify(lib)); } catch { /* sem armazenamento: vale só nesta sessão */ }
}

export const useBrushLib = create<LibState>((set, get) => ({
  lib: load(),
  rev: 0,
  update: (fn) => { const lib = fn(get().lib); if (lib !== get().lib) { save(lib); set({ lib, rev: get().rev + 1 }); } },
  sync: (brushes) => { const lib = reconcile(get().lib, brushes); save(lib); set({ lib, rev: get().rev + 1 }); },
  bump: () => set({ rev: get().rev + 1 }),
}));
