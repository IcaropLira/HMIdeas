// Miniatura fiel (0.30): foto do quadro tirada pelo renderer (carimbos, texturas, desfoque), refeita pouco depois de
// cada mudança. Enquanto não há foto (ou sem WebGL), quem usa mostra a miniatura em SVG.
import { useEffect, useState } from "react";
import { Snapshot, activeRenderer, onSceneChange } from "../render/sceneRegistry";

/** `fixed`: a foto fica só na caixa dada (folha de caderno); senão cresce até cobrir toda a tinta. */
export function useSceneThumb(b: { x: number; y: number; w: number; h: number } | null, max: number, layerId?: string, fixed = false): Snapshot | null {
  const [shot, setShot] = useState<Snapshot | null>(null);
  const key = b ? `${b.x.toFixed(1)}|${b.y.toFixed(1)}|${b.w.toFixed(1)}|${b.h.toFixed(1)}` : "";
  useEffect(() => {
    if (!b) { setShot(null); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    // espera o quadro ser desenhado (e não refaz a cada evento de um traço em andamento)
    const shoot = () => { clearTimeout(timer); timer = setTimeout(() => setShot(activeRenderer()?.snapshot(b, max, layerId, fixed) ?? null), 350); };
    shoot();
    const off = onSceneChange(shoot);
    return () => { clearTimeout(timer); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, max, layerId, fixed]);
  return shot;
}

/** viewBox que também cobre a foto. */
export function unionBox(vb: string, s: Snapshot | null, fixed: boolean): string {
  if (!s || fixed) return vb;
  const [x, y, w, h] = vb.split(" ").map(Number);
  const x0 = Math.min(x, s.x), y0 = Math.min(y, s.y);
  return `${x0} ${y0} ${Math.max(x + w, s.x + s.w) - x0} ${Math.max(y + h, s.y + s.h) - y0}`;
}
