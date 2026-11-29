// Pré-visualização de um brush: uma onda com pressão subindo e descendo, desenhada com a MESMA malha
// do traço de verdade (buildStrokeMesh), então reflete cor, pressão e afilamento atuais.
import { useEffect, useMemo, useRef, useState } from "react";
import { maskCanvas } from "../render/tipMask";
import { drawStrokeCanvas } from "../render/dabCanvas";
import { tipCanvas } from "../render/tipShapes";
import { DEFAULT_TIP } from "../core/engine";
import { Brush, brushDyn } from "../core/brushes";
import { InkPoint } from "../core/model";
import { InkStyle, buildStrokeMesh, meshToSvgPath } from "../core/strokeMesh";
import { EngineCfg } from "../core/engine";

export const PREVIEW_W = 120;
export const PREVIEW_H = 34;

const SAMPLE: InkPoint[] = Array.from({ length: 40 }, (_, i) => {
  const t = i / 39;
  return { x: 10 + t * (PREVIEW_W - 20), y: PREVIEW_H / 2 + Math.sin(t * Math.PI * 2) * 7, p: 0.2 + 0.7 * Math.sin(Math.PI * t) };
});

interface Props {
  brush: Brush;
  color: string;
  /** Espessura escolhida no controle (antes do multiplicador do brush). */
  width: number;
  sens: number;
  taper: number;
  opacity: number;
  /** Motor ativo (decide fita ou carimbos e a dinâmica). */
  cfg?: EngineCfg;
}

export function BrushPreview({ brush, color, width, sens, taper, opacity, cfg }: Props) {
  const { d, st } = useMemo(() => {
    const w = Math.min(width * brush.size, PREVIEW_H * 0.5);
    const dyn = brushDyn(brush, cfg);
    const st = { color, width: w, sens, taper: brush.taper ?? taper, brush: brush.id, opacity: brush.opacity * opacity, dyn };
    if (dyn.render === "dab") return { d: "", st };
    const mesh = buildStrokeMesh(SAMPLE, st);
    return { d: mesh ? meshToSvgPath(mesh) : "", st: null };
  }, [brush, color, width, sens, taper, opacity, cfg]);
  if (st) return <DabPreview st={st} brush={brush} />;

  // Sem mix-blend-mode: ele força o navegador a recompor o canvas WebGL por baixo (lento em WebKitGTK).
  return (
    <svg className="bprev" viewBox={`0 0 ${PREVIEW_W} ${PREVIEW_H}`} aria-hidden="true">
      <path d={d} fill={color} fillRule="nonzero" opacity={brush.opacity * opacity} />
    </svg>
  );
}

/** Carimbos: desenhados em canvas 2D com a ponta real (forma/imagem), dinâmicas e textura (render/dabCanvas.ts). */
function DabPreview({ st, brush }: { st: InkStyle; brush: Brush }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const img = brush.tip?.image, tex = brush.texture;
  const [res, setRes] = useState<{ tip: HTMLCanvasElement | null; texture: HTMLCanvasElement | null }>({ tip: null, texture: null });
  useEffect(() => {
    let alive = true;
    setRes({ tip: null, texture: null });
    void Promise.all([img ? maskCanvas(img, "tip") : null, tex ? maskCanvas(tex.id, "texture", !!tex.invert) : null])
      .then(([tip, texture]) => { if (alive) setRes({ tip, texture }); });
    return () => { alive = false; };
  }, [img, tex?.id, tex?.invert]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const k = 2;
    c.width = PREVIEW_W * k; c.height = PREVIEW_H * k;
    const g = c.getContext("2d")!;
    g.setTransform(k, 0, 0, k, 0, 0);
    const t = { ...DEFAULT_TIP, ...st.dyn?.tip };
    drawStrokeCanvas(g, SAMPLE, st, { tip: res.tip ?? tipCanvas(t.shape, t.hardness, t.wet ?? 0), texture: res.texture, dual: t.dual ? tipCanvas(t.dual.shape, t.dual.hardness) : null });
  }, [st, res]);
  return <canvas ref={ref} className="bprev" aria-hidden="true" />;
}
