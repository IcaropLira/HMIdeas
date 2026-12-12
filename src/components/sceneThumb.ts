// Miniatura fiel (0.30): foto do quadro tirada pelo renderer (carimbos, texturas, desfoque), refeita pouco depois de
// cada mudança. Enquanto não há foto (ou sem WebGL), quem usa mostra a miniatura em SVG.
import { useEffect, useState } from "react";
import { Snapshot, activeRenderer, onSceneChange } from "../render/sceneRegistry";
import { whenIdle } from "../core/idle";
import { perf } from "../core/perf";

/** `fixed`: a foto fica só na caixa dada (folha de caderno); senão cresce até cobrir toda a tinta. */
export function useSceneThumb(b: { x: number; y: number; w: number; h: number } | null, max: number, layerId?: string, fixed = false): Snapshot | null {
  const [shot, setShot] = useState<Snapshot | null>(null);
  const key = b ? `${b.x.toFixed(1)}|${b.y.toFixed(1)}|${b.w.toFixed(1)}|${b.h.toFixed(1)}` : "";
  useEffect(() => {
    if (!b) { setShot(null); return; }
    let timer: ReturnType<typeof setTimeout> | undefined, cancel: (() => void) | null = null;
    // espera o quadro ser desenhado e o navegador ficar livre (0.34): a foto lê pixels da placa de vídeo, e tirada logo
    // depois do traço ela travava o começo do traço seguinte. Miniaturas "depois de uma pausa" esperam mais.
    const take = () => setShot(activeRenderer()?.snapshot(b, max, layerId, fixed) ?? null);
    const shoot = () => { clearTimeout(timer); cancel?.(); timer = setTimeout(() => { cancel = whenIdle(take, 2000); }, perf.liveThumbs ? 400 : 1600); };
    shoot();
    const off = onSceneChange(shoot);
    return () => { clearTimeout(timer); cancel?.(); off(); };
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
