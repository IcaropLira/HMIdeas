// Pincéis do Clip Studio (0.20): os 8 que vêm com o app (convertidos dos .sut do dono, imagens em src/assets/csp)
// e a importação de qualquer .sut pelo painel de pincéis.
import { registerAsset } from "../core/assets";
import { Brush, listBrushes, registerNativeBrush } from "../core/brushes";
import { useBrushLib } from "../core/brushLibrary";
import { importBrushes, saveBrushAssets, saveCustomBrushes } from "../core/brushPresets";
import { parseSut } from "../core/sutBrush";
import defs from "../assets/csp/brushes.json";
import chalky from "../assets/csp/chalky-square-classico-tip.png?inline";
import borrah from "../assets/csp/d-borrah-tip.png?inline";
import lapis from "../assets/csp/lapis-de-rascunho-tip.png?inline";
import pingos from "../assets/csp/pingos-tip.png?inline";
import pontinhos from "../assets/csp/pontinhos-tip.png?inline";
import quadradoTip from "../assets/csp/quadrado-v2-tip.png?inline";
import quadradoTex from "../assets/csp/quadrado-v2-texture.png?inline";

const IMAGES: Record<string, string> = {
  "csp:chalky-square-classico-tip": chalky,
  "csp:d-borrah-tip": borrah,
  "csp:lapis-de-rascunho-tip": lapis,
  "csp:pingos-tip": pingos,
  "csp:pontinhos-tip": pontinhos,
  "csp:quadrado-v2-tip": quadradoTip,
  "csp:quadrado-v2-texture": quadradoTex,
};

let done = false;
export function initCspBrushes() {
  if (done) return;
  done = true;
  for (const [id, url] of Object.entries(IMAGES)) registerAsset(id, url);
  for (const b of defs as unknown as Brush[]) registerNativeBrush(b);
}

const toDataUrl = (png: Uint8Array) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error("Imagem do pincel ilegível."));
    r.readAsDataURL(new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }));
  });

/** Importa arquivos .sut: registra imagens e pincéis (com ids próprios) e salva. Devolve os pincéis e avisos. */
export async function importSutFiles(files: File[]): Promise<{ brushes: Brush[]; notes: string[] }> {
  const brushes: Brush[] = [];
  const notes: string[] = [];
  for (const f of files) {
    try {
      const r = parseSut(new Uint8Array(await f.arrayBuffer()));
      if (r.tip) registerAsset(r.tip.id, await toDataUrl(r.tip.png));
      if (r.texture) registerAsset(r.texture.id, await toDataUrl(r.texture.png));
      const added = importBrushes([{ ...r.brush, group: "Importados (.sut)" }], []);
      brushes.push(...added);
      for (const n of r.notes) notes.push(`${r.brush.label}: ${n}`);
    } catch (e) {
      notes.push(`${f.name}: ${e instanceof Error ? e.message : "não foi possível ler"}`);
    }
  }
  if (brushes.length) { saveCustomBrushes(); saveBrushAssets(); useBrushLib.getState().sync(listBrushes()); }
  return { brushes, notes };
}
