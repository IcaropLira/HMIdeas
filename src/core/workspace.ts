// Áreas de trabalho (workspaces): layout dos painéis acopláveis + barras de ferramentas + quais barras da janela
// aparecem (menu, opções, status). Trocar de área de trabalho NUNCA mexe no documento. O estado é salvo em
// localStorage; as áreas prontas podem ser alteradas e restauradas ao padrão.
import { create } from "zustand";
import { DEFAULT_LAYOUT, PHONE_LAYOUT, Layout, makeLayout, normalizeLayout, useLayout } from "./layout";
import { AccentId, useTheme } from "./theme";
import { DockLayout, PanelId, clampFloats, dockOf, normalizeDock, openPanel, removePanel, togglePanel } from "./docking";

export interface Chrome {
  /** Barra de menus (Arquivo, Editar…). */
  menubar: boolean;
  /** Barra de opções da ferramenta/seleção (embaixo do menu). */
  optionsbar: boolean;
  /** Barra de status (zoom, coordenadas, página, estado do documento). */
  statusbar: boolean;
  /** Pílulas flutuantes do topo (caderno/páginas e zoom/salvar) — o visual clássico. */
  pills: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  /** Área pronta de onde veio (para "Restaurar"). */
  preset?: PresetId;
  dock: DockLayout;
  toolbar: Layout;
  chrome: Chrome;
  /** 0.21: visual que a área aplica ao entrar (tema, destaque) — as áreas "Clip Studio" e "GoodNotes". */
  look?: { theme?: string; accent?: AccentId };
}

export type PresetId = "geral" | "desenho" | "mapas" | "escrita" | "estudos" | "organizacao" | "minimalista" | "clipstudio" | "goodnotes";

const FULL: Chrome = { menubar: true, optionsbar: true, statusbar: true, pills: false };

export const PRESETS: { id: PresetId; name: string; hint: string; make: () => Omit<Workspace, "id" | "name" | "preset"> }[] = [
  {
    id: "geral", name: "Geral", hint: "Menus, opções da ferramenta, propriedades e objetos à direita",
    make: () => ({
      chrome: FULL,
      toolbar: makeLayout({ left: [["select", "pen", "text", "eraser", "laser", "hand"], ["shape", "line", "options", "quick"], ["blocks", "insert", "templates"]], bottom: [["mindmap", "frame"]] }), // 0.28: cor e espessura já estão na barra de opções
      dock: dockOf({ right: { size: 300, stacks: [{ panels: ["props", "transform", "align"], size: 1.1 }, { panels: ["objects", "layers", "history"], size: 1 }] } }),
    }),
  },
  {
    id: "desenho", name: "Desenho", hint: "Caneta, pincéis, cores e camadas à mão",
    make: () => ({
      chrome: FULL,
      toolbar: makeLayout({ left: [["select", "pen", "eraser", "blur", "fill", "gradient", "ruler", "liquify", "hand"], ["shape", "line", "text"], ["options"]], bottom: [["size"]] }),
      dock: dockOf({ right: { size: 300, stacks: [{ panels: ["colors"], size: 1.1 }, { panels: ["brushes", "props"], size: 1.2 }, { panels: ["layers", "navigator"], size: 0.9 }] } }),
    }),
  },
  {
    id: "mapas", name: "Mapas mentais", hint: "Mapa & quadros, objetos e conexões",
    make: () => ({
      chrome: FULL,
      toolbar: makeLayout({ left: [["select", "mindmap", "frame", "text"], ["shape", "line", "pen"], ["blocks", "insert", "templates"]], bottom: [["colors"]] }),
      dock: dockOf({ right: { size: 320, stacks: [{ panels: ["map", "props"], size: 1.3 }, { panels: ["objects", "navigator"], size: 1 }] } }),
    }),
  },
  {
    id: "escrita", name: "Escrita", hint: "Texto em destaque, pouca coisa na tela",
    make: () => ({
      chrome: { menubar: true, optionsbar: true, statusbar: true, pills: false },
      toolbar: makeLayout({ bottom: [["select", "text", "pen", "eraser", "tape", "hand"], ["pens"], ["blocks", "insert"]] }),
      dock: dockOf({ right: { size: 300, iconic: false, stacks: [{ panels: ["text", "props"], size: 1 }, { panels: ["library"], size: 1 }] } }),
    }),
  },
  {
    id: "estudos", name: "Estudos", hint: "Biblioteca de blocos, grafos, matemática e modelos",
    make: () => ({
      chrome: FULL,
      toolbar: makeLayout({ left: [["select", "pen", "text", "eraser", "tape", "laser", "hand"], ["shape", "line", "options", "quick"]], bottom: [["vertex", "edge", "science", "mindmap"], ["blocks", "insert", "templates"], ["colors", "size"]] }),
      dock: dockOf({ right: { size: 330, stacks: [{ panels: ["study", "library", "materials"], size: 1.3 }, { panels: ["science", "props"], size: 1 }] } }),
    }),
  },
  {
    id: "organizacao", name: "Organização", hint: "Objetos e camadas à esquerda; alinhar e transformar à direita",
    make: () => ({
      chrome: FULL,
      toolbar: makeLayout({ bottom: [["select", "pen", "text", "eraser", "hand"], ["shape", "line", "options", "quick"], ["blocks", "insert"]] }),
      dock: dockOf({
        left: { size: 280, stacks: [{ panels: ["objects", "layers"], size: 1 }] },
        right: { size: 290, stacks: [{ panels: ["organize", "align"], size: 1.2 }, { panels: ["transform", "props"], size: 1 }] },
      }),
    }),
  },
  {
    id: "clipstudio", name: "Painting", hint: "Para pintar: tema escuro, ferramentas à esquerda com subferramentas, propriedades, tamanho do pincel e roda de cores; navegador e camadas à direita",
    make: () => ({
      chrome: FULL,
      look: { theme: "clipstudio", accent: "blue" },
      toolbar: makeLayout({ left: [["hand", "select", "pen", "eraser", "blur", "picker", "shape", "line", "fill", "gradient", "ruler", "liquify", "text", "tape", "laser", "view"]] }),
      dock: dockOf({
        left: { size: 262, stacks: [{ panels: ["subtools"], size: 0.9 }, { panels: ["props"], size: 1.1 }, { panels: ["brushsize"], size: 0.9 }, { panels: ["colorwheel", "colors"], size: 1.2 }] },
        right: { size: 290, stacks: [{ panels: ["navigator"], size: 0.7 }, { panels: ["layers", "layerprops", "history"], size: 1.5 }] }, // 0.29: Propriedades da camada vira aba (repetia o que já está em Camadas)
      }),
    }),
  },
  {
    id: "goodnotes", name: "Notas", hint: "Para anotar: barra azul de ferramentas em cima, canetas, 3 espessuras e cores logo abaixo; só a folha no resto",
    make: () => ({
      chrome: { menubar: false, optionsbar: false, statusbar: false, pills: true },
      look: { theme: "goodnotes", accent: "blue" },
      toolbar: makeLayout({ top: [["hand", "pen", "eraser", "select", "text", "shape", "insert", "blocks", "tape", "laser"], ["penbar"]] }),
      dock: dockOf({}),
    }),
  },
  {
    id: "minimalista", name: "Minimalista", hint: "Só o quadro e as barras flutuantes (o visual clássico)",
    make: () => ({
      chrome: { menubar: false, optionsbar: false, statusbar: false, pills: true },
      toolbar: normalizeLayout(typeof window !== "undefined" && window.innerWidth < 640 ? PHONE_LAYOUT : DEFAULT_LAYOUT),
      dock: dockOf({}),
    }),
  },
];

export const presetWorkspace = (id: PresetId): Workspace => {
  const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
  return { id: p.id, name: p.name, preset: p.id, ...p.make() };
};

const cleanChrome = (raw: unknown, d: Chrome): Chrome => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const b = (k: keyof Chrome) => (typeof r[k] === "boolean" ? (r[k] as boolean) : d[k]);
  return { menubar: b("menubar"), optionsbar: b("optionsbar"), statusbar: b("statusbar"), pills: b("pills") };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeWorkspace(raw: any, fallbackId: string): Workspace | null {
  if (!raw || typeof raw !== "object") return null;
  const preset = PRESETS.some((p) => p.id === raw.preset) ? (raw.preset as PresetId) : undefined;
  const base = preset ? presetWorkspace(preset) : presetWorkspace("geral");
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 60) : fallbackId,
    name: (typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : base.name).slice(0, 40),
    ...(preset ? { preset } : {}),
    dock: raw.dock ? normalizeDock(raw.dock) : base.dock,
    toolbar: raw.toolbar ? normalizeLayout(raw.toolbar) : base.toolbar,
    chrome: cleanChrome(raw.chrome, base.chrome),
    ...(raw.look && typeof raw.look === "object" ? { look: { ...(typeof raw.look.theme === "string" ? { theme: raw.look.theme.slice(0, 60) } : {}), ...(typeof raw.look.accent === "string" ? { accent: raw.look.accent as AccentId } : {}) } } : base.look ? { look: base.look } : {}),
  };
}

/** Lista válida: as áreas prontas sempre existem (na ordem), as do usuário vêm depois. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeList(raw: any): Workspace[] {
  const list: Workspace[] = [];
  const seen = new Set<string>();
  for (const w of Array.isArray(raw) ? raw : []) {
    const n = normalizeWorkspace(w, `ws-${list.length}`);
    if (n && !seen.has(n.id)) { seen.add(n.id); list.push(n); }
  }
  // nomes antigos (marcas) das áreas prontas viram os novos (0.23); nome escolhido pelo usuário fica
  const OLD: Record<string, string> = { "Clip Studio": "Painting", GoodNotes: "Notas" };
  const out = PRESETS.map((p) => {
    const w = list.find((x) => x.id === p.id);
    return w ? (OLD[w.name] ? { ...w, name: p.name } : w) : presetWorkspace(p.id);
  });
  return [...out, ...list.filter((w) => !PRESETS.some((p) => p.id === w.id))];
}

export const WORKSPACE_KEY = "hm-ideas:workspaces-v1";

interface Saved { active: string; list: Workspace[] }

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? "null");
    const list = normalizeList(raw?.list);
    const active = list.some((w) => w.id === raw?.active) ? raw.active : defaultActive();
    return { active, list };
  } catch {
    return { active: defaultActive(), list: normalizeList([]) };
  }
}

/** Primeira vez: tela larga começa na área "Geral"; celular/tablet em pé, na "Minimalista" (painéis ocupariam o desenho). */
const defaultActive = (): PresetId => (typeof window !== "undefined" && window.innerWidth < 1000 ? "minimalista" : "geral");

interface WorkspaceState {
  list: Workspace[];
  activeId: string;
  dock: DockLayout;
  chrome: Chrome;
  setDock: (L: DockLayout, persist?: boolean) => void;
  updateDock: (fn: (L: DockLayout) => DockLayout) => void;
  setChrome: (patch: Partial<Chrome>) => void;
  switchTo: (id: string) => void;
  /** Nova área a partir da atual. */
  create: (name: string) => string;
  duplicate: (id: string) => string;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  restore: (id: string) => void;
  importJson: (text: string) => string | null;
  exportJson: (id: string) => string;
}

const store = () => (typeof localStorage !== "undefined" ? localStorage : null);

export const useWorkspace = create<WorkspaceState>((set, get) => {
  const initial = typeof localStorage !== "undefined" ? load() : { active: "geral", list: normalizeList([]) };
  const cur = initial.list.find((w) => w.id === initial.active)!;

  const save = () => {
    const { list, activeId } = get();
    try { store()?.setItem(WORKSPACE_KEY, JSON.stringify({ active: activeId, list })); } catch { /* sem armazenamento */ }
  };
  /** Grava o estado vivo dentro da área ativa. */
  const sync = (patch: Partial<Workspace>) => {
    const { list, activeId } = get();
    set({ list: list.map((w) => (w.id === activeId ? { ...w, ...patch } : w)) });
    save();
  };
  const apply = (w: Workspace) => {
    set({ activeId: w.id, dock: w.dock, chrome: w.chrome });
    useLayout.getState().setLayout(w.toolbar);
    applyLook(w);
    save();
  };
  const freshId = () => `ws-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  return {
    list: initial.list,
    activeId: initial.active,
    dock: cur.dock,
    chrome: cur.chrome,
    setDock: (dock, persist = true) => { set({ dock }); if (persist) sync({ dock }); },
    updateDock: (fn) => { const dock = fn(get().dock); if (dock !== get().dock) { set({ dock }); sync({ dock }); } },
    setChrome: (patch) => { const chrome = { ...get().chrome, ...patch }; set({ chrome }); sync({ chrome }); },
    switchTo: (id) => {
      const w = get().list.find((x) => x.id === id);
      if (w) apply(w);
    },
    create: (name) => {
      const { dock, chrome } = get();
      const w: Workspace = { id: freshId(), name: name.trim().slice(0, 40) || "Minha área", dock, chrome, toolbar: useLayout.getState().layout };
      set({ list: [...get().list, w] });
      apply(w);
      return w.id;
    },
    duplicate: (id) => {
      const src = get().list.find((x) => x.id === id);
      if (!src) return id;
      const w: Workspace = { ...src, id: freshId(), name: `${src.name} (cópia)`.slice(0, 40), preset: undefined };
      delete w.preset;
      set({ list: [...get().list, w] });
      save();
      return w.id;
    },
    rename: (id, name) => {
      const n = name.trim().slice(0, 40);
      if (!n) return;
      set({ list: get().list.map((w) => (w.id === id ? { ...w, name: n } : w)) });
      save();
    },
    remove: (id) => {
      if (PRESETS.some((p) => p.id === id)) return; // as prontas só se restauram
      const list = get().list.filter((w) => w.id !== id);
      set({ list });
      if (get().activeId === id) apply(list[0]);
      else save();
    },
    restore: (id) => {
      const w = get().list.find((x) => x.id === id);
      if (!w) return;
      const fresh: Workspace = w.preset ? { ...presetWorkspace(w.preset), id: w.id, name: w.preset === w.id ? presetWorkspace(w.preset).name : w.name } : w;
      set({ list: get().list.map((x) => (x.id === id ? fresh : x)) });
      if (get().activeId === id) apply(fresh);
      else save();
    },
    importJson: (text) => {
      try {
        const raw = JSON.parse(text);
        const w = normalizeWorkspace(raw?.workspace ?? raw, freshId());
        if (!w) return null;
        const id = freshId();
        const n: Workspace = { ...w, id, preset: undefined };
        delete n.preset;
        set({ list: [...get().list, n] });
        apply(n);
        return id;
      } catch {
        return null;
      }
    },
    exportJson: (id) => {
      const w = get().list.find((x) => x.id === id) ?? get().list[0];
      return JSON.stringify({ app: "hm-ideas", kind: "workspace", version: 1, workspace: w }, null, 2);
    },
  };
});

/** Liga a barra de ferramentas (useLayout) à área ativa e recupera janelas fora da tela. */
export function initWorkspaces(): () => void {
  const st = useWorkspace.getState();
  const w = st.list.find((x) => x.id === st.activeId);
  if (w) useLayout.getState().setLayout(w.toolbar);
  initLook();
  const unsub = useLayout.subscribe((s, prev) => {
    if (s.layout === prev.layout) return;
    const { list, activeId } = useWorkspace.getState();
    useWorkspace.setState({ list: list.map((x) => (x.id === activeId ? { ...x, toolbar: s.layout } : x)) });
    try { localStorage.setItem(WORKSPACE_KEY, JSON.stringify({ active: activeId, list: useWorkspace.getState().list })); } catch { /* */ }
  });
  const fix = () => useWorkspace.getState().updateDock((L) => clampFloats(L, window.innerWidth, window.innerHeight));
  fix();
  window.addEventListener("resize", fix);
  return () => { unsub(); window.removeEventListener("resize", fix); };
}

// atalhos usados pelos comandos e menus
export const togglePanelCmd = (id: PanelId) => useWorkspace.getState().updateDock((L) => togglePanel(L, id));
export const showPanel = (id: PanelId) => useWorkspace.getState().updateDock((L) => openPanel(L, id));
export const hidePanel = (id: PanelId) => useWorkspace.getState().updateDock((L) => removePanel(L, id));

/** Tema/destaque da área e o atributo `data-ws` (o CSS das áreas "Clip Studio" e "GoodNotes" usa). Ao sair de uma área com
 *  visual próprio, volta o tema que o usuário usava antes dela. */
const BEFORE_KEY = "hm-ideas:theme-before-look";
export function applyLook(w: Workspace) {
  if (typeof document !== "undefined") document.documentElement.dataset.ws = w.preset ?? "custom";
  const t = useTheme.getState();
  let before: { mode: string; accent: AccentId } | null = null;
  try { before = JSON.parse(localStorage.getItem(BEFORE_KEY) || "null"); } catch { /* nada */ }
  if (w.look?.theme || w.look?.accent) {
    if (!before) { try { localStorage.setItem(BEFORE_KEY, JSON.stringify({ mode: t.mode, accent: t.accent })); } catch { /* sem armazenamento */ } }
    if (w.look.theme && t.mode !== w.look.theme) t.setMode(w.look.theme);
    if (w.look.accent && t.accent !== w.look.accent) t.setAccent(w.look.accent);
  } else if (before) {
    try { localStorage.removeItem(BEFORE_KEY); } catch { /* nada */ }
    if (t.mode !== before.mode) t.setMode(before.mode);
    if (t.accent !== before.accent) t.setAccent(before.accent);
  }
}

/** Na partida: só o atributo (o tema já foi lido das preferências). */
export function initLook() {
  const s = useWorkspace.getState();
  const w = s.list.find((x) => x.id === s.activeId);
  if (w && typeof document !== "undefined") document.documentElement.dataset.ws = w.preset ?? "custom";
}
