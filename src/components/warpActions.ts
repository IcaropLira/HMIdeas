// Deformar (0.25): estado do modo (fora do desfazer) e a prévia ao vivo. Aplicar = um passo de desfazer; cancelar volta tudo.
import { create } from "zustand";
import { selectActivePage, useDoc, useSel } from "../core/store";
import { useUI } from "../core/ui";
import { interactiveElements } from "../core/layers";
import type { HirakuDoc, HirakuElement } from "../core/model";
import { bilinearMap, meshGrid, meshMap, perspectiveMap, warpBox, warpElement, type Box, type MapFn, type P } from "../core/warp";

export type WarpKind = "perspective" | "distort" | "mesh";
interface WarpState {
  active: boolean;
  kind: WarpKind;
  cols: number;
  rows: number;
  box: Box | null;
  /** Alças: 4 cantos (TL, TR, BR, BL) ou a grade da malha (linha por linha). */
  handles: P[];
  ids: string[];
  base: HirakuDoc | null;
  set: (p: Partial<Omit<WarpState, "set">>) => void;
}
export const useWarp = create<WarpState>((set) => ({
  active: false, kind: "perspective", cols: 3, rows: 3, box: null, handles: [], ids: [], base: null,
  set: (p) => set(p),
}));

const corners = (b: Box): P[] => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
const initial = (kind: WarpKind, b: Box, cols: number, rows: number) => (kind === "mesh" ? meshGrid(b, cols, rows) : corners(b));

/** Entra no modo com a seleção atual. */
export function startWarp(kind: WarpKind = useWarp.getState().kind) {
  const page = selectActivePage(useDoc.getState());
  const ids = useSel.getState().ids;
  const set = new Set(ids);
  const els = interactiveElements(page).filter((e) => set.has(e.id));
  const box = warpBox(els);
  if (!box || !els.length) { useUI.getState().showToast("Selecione o que vai deformar."); return; }
  const w = useWarp.getState();
  useWarp.getState().set({ active: true, kind, box, ids: els.map((e) => e.id), base: useDoc.getState().doc, handles: initial(kind, box, w.cols, w.rows) });
  useSel.getState().set([]); // a moldura da seleção atrapalharia as alças; volta ao sair
}

export function warpMap(): MapFn | null {
  const w = useWarp.getState();
  if (!w.box) return null;
  const h = w.handles;
  if (w.kind === "mesh") return meshMap(w.box, w.cols, w.rows, h);
  const q = [h[0], h[1], h[2], h[3]] as [P, P, P, P];
  return w.kind === "perspective" ? perspectiveMap(w.box, q) : bilinearMap(w.box, q);
}

/** Refaz a prévia a partir do documento de antes (sem acumular erro). */
export function previewWarp() {
  const w = useWarp.getState();
  const map = warpMap();
  if (!w.base || !map || !w.box) return;
  const page = w.base.pages.find((p) => p.id === useDoc.getState().activePageId);
  if (!page) return;
  const ids = new Set(w.ids);
  const seg = Math.max(w.box.w, w.box.h) / 60;
  const elements = page.elements.map((e): HirakuElement => (ids.has(e.id) ? warpElement(e, map, seg) : e));
  useDoc.setState({ doc: { ...w.base, pages: w.base.pages.map((p) => (p.id === page.id ? { ...p, elements } : p)) } });
}

export function moveHandle(i: number, p: P) {
  const w = useWarp.getState();
  const handles = w.handles.map((h, k) => (k === i ? p : h));
  w.set({ handles });
  previewWarp();
}

/** Troca o tipo (ou a grade) mantendo a seleção; recomeça das alças retas. */
export function setWarpKind(kind: WarpKind, cols?: number, rows?: number) {
  const w = useWarp.getState();
  const c = cols ?? w.cols, r = rows ?? w.rows;
  if (!w.active || !w.box) { w.set({ kind, cols: c, rows: r }); return; }
  w.set({ kind, cols: c, rows: r, handles: initial(kind, w.box, c, r) });
  previewWarp();
}

export function resetWarp() { setWarpKind(useWarp.getState().kind); }

export function applyWarp() {
  const w = useWarp.getState();
  if (w.base) useDoc.getState().endPreview(w.base);
  w.set({ active: false, base: null, box: null, handles: [] });
  useSel.getState().set(w.ids);
}
export function cancelWarp() {
  const w = useWarp.getState();
  if (w.base) useDoc.getState().cancelPreview(w.base);
  w.set({ active: false, base: null, box: null, handles: [] });
  useSel.getState().set(w.ids);
}

/** Linhas do contorno/grade para o desenho das alças. */
export function warpLines(): P[][] {
  const w = useWarp.getState();
  const h = w.handles;
  if (!h.length) return [];
  if (w.kind !== "mesh") return [[h[0], h[1], h[2], h[3], h[0]]];
  const out: P[][] = [];
  for (let r = 0; r <= w.rows; r++) out.push(Array.from({ length: w.cols + 1 }, (_, c) => h[r * (w.cols + 1) + c]));
  for (let c = 0; c <= w.cols; c++) out.push(Array.from({ length: w.rows + 1 }, (_, r) => h[r * (w.cols + 1) + c]));
  return out;
}

// trocar de página (ou abrir outro caderno) no meio: aplica o que já foi feito na página de origem
useDoc.subscribe((s, prev) => {
  const w = useWarp.getState();
  if (!w.active || s.activePageId === prev.activePageId) return;
  if (s.doc.pages.some((p) => p.id === prev.activePageId) && w.base && s.doc.pages.length === w.base.pages.length) applyWarp();
  else w.set({ active: false, base: null, box: null, handles: [] }); // outro caderno: só sai do modo
});
