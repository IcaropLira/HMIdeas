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

const samples = new Map<string, InkPoint[]>();
/** Onda com a pressão subindo e descendo, do tamanho da prévia (0.30: a Subferramenta usa uma faixa larga). */
function sampleFor(w: number, h: number): InkPoint[] {
  const key = `${w}x${h}`;
  let s = samples.get(key);
  if (!s) {
    const n = Math.max(40, Math.round(w / 3));
    s = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return { x: 10 + t * (w - 20), y: h / 2 + Math.sin(t * Math.PI * (w > 160 ? 1 : 2)) * Math.min(7, h * 0.22) * (w > 160 ? -1 : 1), p: 0.2 + 0.7 * Math.sin(Math.PI * t) };
    });
    samples.set(key, s);
  }
  return s;
}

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
  /** Tamanho da prévia (padrão 120 × 34). */
  w?: number;
  h?: number;
}

export function BrushPreview({ brush, color, width, sens, taper, opacity, cfg, w: PW = PREVIEW_W, h: PH = PREVIEW_H }: Props) {
  const { d, st } = useMemo(() => {
    const w = Math.min(width * brush.size, PH * 0.5);
    const dyn = brushDyn(brush, cfg);
    const st = { color, width: w, sens, taper: brush.taper ?? taper, brush: brush.id, opacity: brush.opacity * opacity, dyn };
    if (dyn.render === "dab") return { d: "", st };
    const mesh = buildStrokeMesh(sampleFor(PW, PH), st);
    return { d: mesh ? meshToSvgPath(mesh) : "", st: null };
  }, [brush, color, width, sens, taper, opacity, cfg, PW, PH]);
  if (st) return <DabPreview st={st} brush={brush} w={PW} h={PH} />;

  // Sem mix-blend-mode: ele força o navegador a recompor o canvas WebGL por baixo (lento em WebKitGTK).
  return (
    <svg className="bprev" viewBox={`0 0 ${PW} ${PH}`} aria-hidden="true">
      <path d={d} fill={color} fillRule="nonzero" opacity={brush.opacity * opacity} />
    </svg>
  );
}

/** Carimbos: desenhados em canvas 2D com a ponta real (forma/imagem), dinâmicas e textura (render/dabCanvas.ts). */
function DabPreview({ st, brush, w, h }: { st: InkStyle; brush: Brush; w: number; h: number }) {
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
    c.width = w * k; c.height = h * k;
    const g = c.getContext("2d")!;
    g.setTransform(k, 0, 0, k, 0, 0);
    const t = { ...DEFAULT_TIP, ...st.dyn?.tip };
    drawStrokeCanvas(g, sampleFor(w, h), st, { tip: res.tip ?? tipCanvas(t.shape, t.hardness, t.wet ?? 0), texture: res.texture, dual: t.dual ? tipCanvas(t.dual.shape, t.dual.hardness) : null });
  }, [st, res, w, h]);
  return <canvas ref={ref} className="bprev" aria-hidden="true" />;
}
