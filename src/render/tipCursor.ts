// Contorno da ponta para o cursor do pincel (0.30): a forma real (imagem, forma, dureza) já com proporção e ângulo.
import { DabTip } from "../core/engine";
import { assetMaskCanvas } from "./assetTextures";
import { tipCanvas, tipContour } from "./tipShapes";

export interface TipOutline {
  /** Segmentos (x0, y0, x1, y1) em −0.5..0.5 do quadrado da ponta; null = círculo. */
  seg: Float32Array | null;
  roundness: number;
  /** Radianos. */
  angle: number;
  flipX: boolean;
  flipY: boolean;
}

/** Contorno da ponta de carimbos (ou null para usar o círculo: fita, ponta redonda dura ou imagem ainda carregando). */
export function tipOutline(tip: Partial<DabTip> | undefined): TipOutline | null {
  if (!tip) return null;
  const shape = tip.shape ?? "round";
  const roundness = tip.roundness ?? 1;
  const angle = ((tip.angle ?? 0) * Math.PI) / 180;
  let seg: Float32Array | null = null;
  if (tip.image) {
    const c = assetMaskCanvas(tip.image, "tip");
    if (c) seg = tipContour(c);
  } else if (shape !== "round") seg = tipContour(tipCanvas(shape, tip.hardness ?? 1));
  if (!seg && roundness > 0.98) return null;
  return { seg, roundness, angle, flipX: !!tip.flipX, flipY: !!tip.flipY };
}
