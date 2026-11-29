// Réguas da página (0.22): ações do store (desfazíveis) + régua escolhida (UI, fora do desfazer).
import { create } from "zustand";
import { useDoc, selectActivePage } from "../core/store";
import type { HirakuDoc, Page } from "../core/model";
import type { Ruler } from "../core/rulers";

export const useRulerUI = create<{ active: string | null; set: (id: string | null) => void }>((set) => ({
  active: null,
  set: (active) => set({ active }),
}));

export const pageRulers = (): Ruler[] => selectActivePage(useDoc.getState()).rulers ?? [];

const withRulers = (p: Page, rulers: Ruler[]): Page => {
  const next: Page = { ...p, rulers };
  if (!rulers.length) delete next.rulers;
  return next;
};

/** Grava as réguas da página ativa (um passo de desfazer). */
export function setRulers(rulers: Ruler[]) {
  useDoc.getState().editPage((p) => withRulers(p, rulers));
}

/** Durante um arraste: muda sem entrar no histórico (feche com `endRulerPreview`). */
export function previewRulers(rulers: Ruler[]) {
  const { doc, activePageId } = useDoc.getState();
  useDoc.setState({ doc: { ...doc, pages: doc.pages.map((p) => (p.id === activePageId ? withRulers(p, rulers) : p)) } });
}
export const endRulerPreview = (base: HirakuDoc) => useDoc.getState().endPreview(base);

export function addRuler(r: Ruler) {
  setRulers([...pageRulers(), r]);
  useRulerUI.getState().set(r.id);
}
export function updateRuler(id: string, patch: Partial<Ruler>) {
  setRulers(pageRulers().map((r) => (r.id === id ? { ...r, ...patch } : r)));
}
export function removeRuler(id: string) {
  setRulers(pageRulers().filter((r) => r.id !== id));
  if (useRulerUI.getState().active === id) useRulerUI.getState().set(null);
}
export function clearRulers() {
  if (pageRulers().length) setRulers([]);
  useRulerUI.getState().set(null);
}
