// Edição do pincel ativo e da biblioteca de pastas (0.30), compartilhada pelo estúdio do pincel, pelo painel
// Propriedades da ferramenta, pela Subferramenta e pelo painel Pincéis.
import { Brush, getBrush, isNativeBrush, listBrushes, registerBrush } from "../core/brushes";
import { deleteCustomBrush, duplicateBrush, importBrushes, parseBrushPack, saveBrushAssets, saveCustomBrushes, serializeBrushPack } from "../core/brushPresets";
import { BrushDynamics, legacySizeParam } from "../core/dynamics";
import { folderOf, moveBrush, placeAfter, removeFolder, useBrushLib } from "../core/brushLibrary";
import { activeBrushId, pickBrush, useTool } from "../core/store";
import { useUI } from "../core/ui";

/** Encaixa na biblioteca os pincéis registrados agora (depois de importar, duplicar ou apagar). */
export const syncBrushLib = () => useBrushLib.getState().sync(listBrushes());

/**
 * Aplica uma mudança no pincel ativo. Pincel nativo vira uma cópia editável ("meu", na mesma pasta) na primeira mudança;
 * a pressão antiga (afinar/opacidade) vira dinâmica para os controles novos. Devolve o id do pincel editado.
 */
export function editActiveBrush(p: Partial<Brush> | ((b: Brush) => Partial<Brush>), onFork?: (copyId: string) => void): string {
  let b = getBrush(activeBrushId(useTool.getState()));
  if (isNativeBrush(b.id)) {
    const src = b.id;
    b = duplicateBrush(b);
    const copy = b.id;
    syncBrushLib();
    useBrushLib.getState().update((l) => placeAfter(l, copy, src));
    onFork?.(b.id);
    pickBrush(b.id);
  }
  let base: Brush = b;
  if (!b.dynamics) {
    const size = legacySizeParam(b.thinning, b.minSize ?? 0.35, b.pressureCurve ?? 1);
    const po = b.pressureOpacity ?? 0;
    const dyn: BrushDynamics = {};
    if (size) dyn.size = size;
    if (po > 0) dyn.opacity = { on: true, sensor: "pressure", curve: { preset: "linear" }, min: 1 - po };
    base = { ...b, dynamics: dyn, thinning: 0, pressureOpacity: 0, size: size ? b.size * 1.3 : b.size };
  }
  const next = { ...base, ...(typeof p === "function" ? p(base) : p) };
  registerBrush(next);
  saveCustomBrushes();
  if (next.tip?.image || next.texture) saveBrushAssets();
  useBrushLib.getState().bump();
  return next.id;
}

/** Cópia do pincel, logo abaixo dele na mesma pasta. */
export function duplicateIntoFolder(source: Brush): Brush {
  const copy = duplicateBrush(source);
  saveCustomBrushes();
  syncBrushLib();
  useBrushLib.getState().update((l) => placeAfter(l, copy.id, source.id));
  return copy;
}

/** Apaga um pincel do usuário (nativos não saem). Devolve false se não deu. */
export function deleteBrush(id: string): boolean {
  if (isNativeBrush(id)) return false;
  const t = useTool.getState();
  deleteCustomBrush(id);
  saveCustomBrushes();
  syncBrushLib();
  if (t.brush === id) t.setBrush("pen");
  if (t.eraserBrush === id) t.set({ eraserBrush: "paint" });
  if (t.blurBrush === id) t.set({ blurBrush: "airbrush" });
  return true;
}

/** Apaga a pasta; os pincéis dela vão para a pasta vizinha (nada é apagado). */
export function deleteFolder(id: string) {
  const lib = useBrushLib.getState().lib;
  if (lib.folders.length < 2) { useUI.getState().showToast("A biblioteca precisa de pelo menos uma pasta."); return; }
  const f = lib.folders.find((x) => x.id === id);
  useBrushLib.getState().update((l) => removeFolder(l, id));
  if (f?.brushes.length) useUI.getState().showToast(`Pasta “${f.name}” removida; os pincéis dela foram para a pasta vizinha.`);
}

export function moveBrushTo(brushId: string, folderId: string, index?: number) {
  useBrushLib.getState().update((l) => moveBrush(l, brushId, folderId, index));
}

function download(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Exporta os pincéis de uma pasta num pacote; o nome da pasta vai como grupo (volta para uma pasta igual ao importar). */
export function exportFolder(id: string) {
  const f = useBrushLib.getState().lib.folders.find((x) => x.id === id);
  if (!f) return;
  const list = f.brushes.map((b) => getBrush(b)).filter((b) => f.brushes.includes(b.id)).map((b) => ({ ...b, group: f.name.slice(0, 40) }));
  if (!list.length) { useUI.getState().showToast("A pasta está vazia."); return; }
  download(`${f.id}.hbrushes.json`, serializeBrushPack(list));
}

/** Importa um pacote .json para dentro de uma pasta (ou para a pasta que o pacote indicar). */
export async function importJsonInto(file: File, folderId?: string): Promise<Brush[]> {
  const incoming = parseBrushPack(await file.text());
  const added = importBrushes(folderId ? incoming.map((b) => ({ ...b, group: undefined })) : incoming, listBrushes());
  saveCustomBrushes();
  syncBrushLib();
  if (folderId) for (const b of added) moveBrushTo(b.id, folderId);
  return added;
}

/** Pasta do pincel ativo (para a Subferramenta abrir nela). */
export const activeFolderId = (): string | null => folderOf(useBrushLib.getState().lib, activeBrushId(useTool.getState()))?.id ?? null;
