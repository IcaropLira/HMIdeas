import { create } from "zustand";

interface UIState {
  sidebarOpen: boolean;
  /** Barra de páginas recolhida numa faixa fina (0.29). Preferência do usuário: lembrada entre sessões. */
  pagesCollapsed: boolean;
  setPagesCollapsed: (v: boolean) => void;
  /** Menu de configurações aberto (personalizar as barras). */
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  /** Estúdio do pincel (0.30): editor completo do pincel ativo. */
  brushStudioOpen: boolean;
  setBrushStudioOpen: (open: boolean) => void;
  /** Aba aberta nas configurações. */
  settingsTab: string;
  setSettingsTab: (tab: string) => void;
  /** Bloco sendo arrastado e o destino sob o ponteiro ("zone:bottom", "block:colors"), para destacar. */
  dragging: string | null;
  dropHint: string | null;
  setDrag: (dragging: string | null, dropHint?: string | null) => void;
  /** Cadernos (gerenciador): janela aberta e nome do caderno atual (mostrado no topo). */
  /** Galerias (modelos, mapas mentais, grafos e figuras). */
  templatesOpen: boolean;
  /** Categoria aberta na galeria de modelos. */
  templatesTab: string;
  /** Biblioteca de blocos (aba inicial). */
  libraryOpen: boolean;
  libraryTab: string;
  setLibraryOpen: (open: boolean, tab?: string) => void;
  setTemplatesOpen: (open: boolean, tab?: string) => void;
  notebooksOpen: boolean;
  setNotebooksOpen: (open: boolean) => void;
  notebookName: string;
  setNotebookName: (name: string) => void;
  toast: { id: number; msg: string } | null;
  /** Pedido para abrir um painel de configurações da barra (botão direito no canvas). */
  panelRequest: { panel: string; x: number; y: number; n: number } | null;
  requestPanel: (panel: string, x: number, y: number) => void;
  setSidebar: (open: boolean) => void;
  showToast: (msg: string) => void;
  /** Um gesto de mover/redimensionar está em andamento (a barra contextual some para não atrapalhar). */
  busy: boolean;
  setBusy: (busy: boolean) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

const COLLAPSE_KEY = "hm-ideas:pages-collapsed";
const readCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } };

/** Estado de interface (não persiste, não entra no desfazer). */
export const useUI = create<UIState>((set) => ({
  sidebarOpen: typeof window !== "undefined" ? window.innerWidth >= 900 : false,
  pagesCollapsed: typeof window !== "undefined" ? readCollapsed() : false,
  setPagesCollapsed: (pagesCollapsed) => {
    try { localStorage.setItem(COLLAPSE_KEY, pagesCollapsed ? "1" : "0"); } catch { /* sem armazenamento */ }
    set({ pagesCollapsed, ...(pagesCollapsed ? {} : { sidebarOpen: true }) });
  },
  settingsOpen: false,
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  brushStudioOpen: false,
  setBrushStudioOpen: (brushStudioOpen) => set({ brushStudioOpen }),
  settingsTab: "aparencia",
  setSettingsTab: (settingsTab) => set({ settingsTab, settingsOpen: true }),
  dragging: null,
  dropHint: null,
  setDrag: (dragging, dropHint = null) => set({ dragging, dropHint }),
  templatesOpen: false,
  templatesTab: "todos",
  libraryOpen: false,
  libraryTab: "todos",
  setLibraryOpen: (libraryOpen, tab) => set((s) => ({ libraryOpen, libraryTab: tab ?? (libraryOpen ? "todos" : s.libraryTab) })),
  setTemplatesOpen: (templatesOpen, tab) => set((s) => ({ templatesOpen, templatesTab: tab ?? (templatesOpen ? "todos" : s.templatesTab) })),
  notebooksOpen: false,
  setNotebooksOpen: (notebooksOpen) => set({ notebooksOpen }),
  notebookName: "",
  setNotebookName: (notebookName) => set({ notebookName }),
  toast: null,
  panelRequest: null,
  requestPanel: (panel, x, y) => set((s) => ({ panelRequest: { panel, x, y, n: (s.panelRequest?.n ?? 0) + 1 } })),
  setSidebar: (sidebarOpen) => set({ sidebarOpen }),
  busy: false,
  setBusy: (busy) => set((s) => (s.busy === busy ? s : { busy })),
  showToast: (msg) => {
    clearTimeout(toastTimer);
    set({ toast: { id: Date.now(), msg } });
    toastTimer = setTimeout(() => set({ toast: null }), 4000);
  },
}));
