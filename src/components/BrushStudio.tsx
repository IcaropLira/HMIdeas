// Estúdio do pincel (0.30): editor completo do pincel ativo, por categorias, com prévia ao vivo e área de teste.
// Mexer num pincel nativo cria uma cópia ("meu") na primeira mudança. Traços já feitos não mudam (guardam a dinâmica).
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Brush, brushDyn, getBrush, isNativeBrush, listBrushes, registerBrush } from "../core/brushes";
import { deleteCustomBrush, duplicateBrush, saveBrushAssets, saveCustomBrushes } from "../core/brushPresets";
import { activeBrushId, activeEngineCfg, pickBrush, useTool } from "../core/store";
import { useUI } from "../core/ui";
import { DEFAULT_DUAL, DEFAULT_TIP, DabTip, DualTip, STABILIZERS, Stabilizer, TIP_SHAPES, TipShape } from "../core/engine";
import { BLEND_GROUPS, LayerBlend } from "../core/model";
import { BrushDynamics, DynParam, ParamDyn, SENSORS, SensorId, defaultParam, legacySizeParam } from "../core/dynamics";
import type { InkPoint } from "../core/model";
import { InkStyle } from "../core/strokeMesh";
import { bytesHash, registerAsset } from "../core/assets";
import { CurveEditor } from "./CurveEditor";
import { drawStrokeCanvas } from "../render/dabCanvas";
import { GEN_TEXTURES, tipCanvas } from "../render/tipShapes";
import { maskCanvas } from "../render/tipMask";

type Cat = "tip" | "size" | "spacing" | "opacity" | "rotation" | "scatter" | "color" | "dual" | "texture" | "paint" | "stab" | "org";
const CATS: { id: Cat; label: string }[] = [
  { id: "tip", label: "Ponta" },
  { id: "size", label: "Tamanho e pressão" },
  { id: "spacing", label: "Espaçamento" },
  { id: "opacity", label: "Opacidade e fluxo" },
  { id: "rotation", label: "Rotação e forma" },
  { id: "scatter", label: "Spray" },
  { id: "color", label: "Cor" },
  { id: "dual", label: "Pincel duplo" },
  { id: "texture", label: "Textura" },
  { id: "paint", label: "Pintura" },
  { id: "stab", label: "Estabilização" },
  { id: "org", label: "Organização" },
];

interface SliderProps { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string; hint?: string }
function Slider({ label, value, min, max, step, onChange, fmt, hint }: SliderProps) {
  return (
    <label className="slider" title={hint}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <output>{fmt ? fmt(value) : `${Math.round(value * 100)}%`}</output>
    </label>
  );
}

function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="row" role="radiogroup" aria-label={label}>
      <span className="rowlabel">{label}</span>
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? "chip sm on" : "chip sm"} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <button type="button" className={on ? "chip sm on" : "chip sm"} aria-pressed={on} onClick={() => onChange(!on)}>{children}</button>;
}

const SENSORS_FOR: Record<DynParam, SensorId[]> = {
  size: ["pressure", "tilt", "speed", "fade", "distance", "random", "strokeRandom"],
  opacity: ["pressure", "tilt", "speed", "fade", "distance", "random", "strokeRandom"],
  flow: ["pressure", "tilt", "speed", "fade", "distance", "random", "strokeRandom"],
  rotation: ["direction", "tiltDir", "pressure", "random", "strokeRandom", "distance"],
  roundness: ["pressure", "tilt", "speed", "random", "strokeRandom"],
  scatter: ["pressure", "tilt", "speed", "fade", "distance"],
  mix: ["pressure", "tilt", "speed", "fade", "distance", "random", "strokeRandom"],
  hue: ["pressure", "tilt", "speed", "fade", "distance", "random", "strokeRandom"],
};

/** Controle de um parâmetro: sensor (ou desligado), mínimo/giro e a curva. */
function DynControl({ title, param, dyn, onChange, minLabel }: { title: string; param: DynParam; dyn?: ParamDyn; onChange: (d: ParamDyn | undefined) => void; minLabel: string }) {
  const on = !!dyn?.on;
  const cur = dyn ?? defaultParam(param);
  return (
    <div className={on ? "dynctl on" : "dynctl"}>
      <div className="dynctl-head">
        <span>{title}</span>
        <select value={on ? cur.sensor : "off"} aria-label={`${title}: sensor`} onChange={(e) => {
          const v = e.target.value;
          onChange(v === "off" ? (dyn ? { ...dyn, on: false } : undefined) : { ...cur, on: true, sensor: v as SensorId });
        }}>
          <option value="off">Desligado</option>
          {SENSORS.filter((s) => SENSORS_FOR[param].includes(s.id)).map((s) => <option key={s.id} value={s.id} title={s.hint}>{s.label}</option>)}
        </select>
      </div>
      {on && (
        <div className="dynctl-body">
          {param === "rotation" || param === "hue"
            ? <Slider label={param === "hue" ? "Giro máximo da matiz" : "Giro máximo"} value={cur.amount ?? 1} min={0} max={1} step={0.01} fmt={(v) => `${Math.round(v * 360)}°`} onChange={(v) => onChange({ ...cur, amount: v })} />
            : param === "mix"
            ? <Slider label="Mistura máxima" value={cur.amount ?? 1} min={0} max={1} step={0.01} onChange={(v) => onChange({ ...cur, amount: v })} />
            : <Slider label={minLabel} value={cur.min} min={0} max={1} step={0.01} onChange={(v) => onChange({ ...cur, min: v })} hint="Valor com o sensor no zero" />}
          <CurveEditor curve={cur.curve} onChange={(c) => onChange({ ...cur, curve: c })} xLabel={SENSORS.find((s) => s.id === cur.sensor)?.label ?? "Sensor"} />
        </div>
      )}
    </div>
  );
}

/** Pontos da prévia: um S com a pressão subindo e descendo. */
function previewPoints(w: number, h: number): InkPoint[] {
  return Array.from({ length: 70 }, (_, i) => {
    const t = i / 69;
    return { x: 18 + t * (w - 36), y: h / 2 + Math.sin(t * Math.PI * 2) * (h * 0.26), p: 0.08 + 0.9 * Math.sin(Math.PI * t) };
  });
}

/** Ponta + textura como canvas para a prévia (imagens carregam assíncronas). */
function useRes(b: Brush) {
  const tip = { ...DEFAULT_TIP, ...b.tip };
  const [img, setImg] = useState<HTMLCanvasElement | null>(null);
  const [tex, setTex] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let alive = true;
    setImg(null);
    if (tip.image) void maskCanvas(tip.image, "tip").then((c) => alive && setImg(c));
    return () => { alive = false; };
  }, [tip.image]);
  useEffect(() => {
    let alive = true;
    setTex(null);
    if (b.texture) void maskCanvas(b.texture.id, "texture", !!b.texture.invert).then((c) => alive && setTex(c));
    return () => { alive = false; };
  }, [b.texture?.id, b.texture?.invert]);
  const [dualImg, setDualImg] = useState<HTMLCanvasElement | null>(null);
  const dual = tip.dual;
  useEffect(() => {
    let alive = true;
    setDualImg(null);
    if (dual?.image) void maskCanvas(dual.image, "tip").then((c) => alive && setDualImg(c));
    return () => { alive = false; };
  }, [dual?.image]);
  return { tip: img ?? tipCanvas(tip.shape, tip.hardness, tip.wet ?? 0), texture: tex, dual: dual ? dualImg ?? tipCanvas(dual.shape, dual.hardness) : null };
}

function StrokeCanvas({ brush, strokes, width, height, onStroke, label }: { brush: Brush; strokes: InkPoint[][]; width: number; height: number; onStroke?: (pts: InkPoint[] | null, done: boolean) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const t = useTool();
  const res = useRes(brush);
  const st: InkStyle = useMemo(() => {
    const cfg = activeEngineCfg();
    const w = Math.min(t.width * brush.size, height * 0.42);
    return { color: t.color, width: w, sens: t.pressureSens, taper: brush.taper ?? t.taper, brush: brush.id, opacity: brush.opacity * t.opacity, dyn: brushDyn(brush, cfg) };
  }, [brush, t.width, t.color, t.pressureSens, t.taper, t.opacity, height]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== width * dpr) { c.width = width * dpr; c.height = height * dpr; }
    const g = c.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const pts of strokes) if (pts.length) drawStrokeCanvas(g, pts, st, res);
  });
  const cur = useRef<InkPoint[] | null>(null);
  const pt = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const r = e.currentTarget.getBoundingClientRect();
    const p: InkPoint = { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height, p: e.pointerType === "mouse" ? 0.5 : Math.max(0.01, e.pressure || 0.5) };
    if (e.pointerType === "pen" && (e.tiltX || e.tiltY)) { p.tx = e.tiltX; p.ty = e.tiltY; }
    return p;
  };
  return (
    <canvas ref={ref} className={onStroke ? "bs-canvas pad" : "bs-canvas"} style={{ width, height }} aria-label={label}
      onPointerDown={onStroke ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); cur.current = [pt(e)]; onStroke(cur.current, false); } : undefined}
      onPointerMove={onStroke ? (e) => { if (!cur.current) return; const evs = e.nativeEvent.getCoalescedEvents?.() ?? []; if (evs.length) for (const ev of evs) cur.current.push(pt({ ...e, clientX: ev.clientX, clientY: ev.clientY, pressure: ev.pressure, tiltX: ev.tiltX, tiltY: ev.tiltY } as React.PointerEvent<HTMLCanvasElement>)); else cur.current.push(pt(e)); onStroke([...cur.current], false); } : undefined}
      onPointerUp={onStroke ? () => { if (cur.current) onStroke(cur.current, true); cur.current = null; } : undefined}
      onPointerCancel={onStroke ? () => { cur.current = null; onStroke(null, true); } : undefined}
    />
  );
}

/** Imagem do arquivo → máscara PNG (lado ≤ 256) registrada como recurso. */
async function loadImageAsset(file: File, prefix: "tip" | "tex"): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 256 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL("image/png");
    const id = `${prefix}:${bytesHash(new TextEncoder().encode(data))}`;
    registerAsset(id, data);
    return id;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

export function BrushStudio() {
  const open = useUI((s) => s.brushStudioOpen);
  const t = useTool();
  const [cat, setCat] = useState<Cat>("tip");
  const [, bump] = useState(0);
  const [pad, setPad] = useState<InkPoint[][]>([]);
  const [live, setLive] = useState<InkPoint[] | null>(null);
  const orig = useRef<{ brush: Brush; copy?: string } | null>(null);
  const tipFile = useRef<HTMLInputElement>(null), texFile = useRef<HTMLInputElement>(null);
  const brush = getBrush(activeBrushId(t));

  useEffect(() => {
    if (!open) { orig.current = null; return; }
    orig.current ??= { brush: getBrush(activeBrushId(useTool.getState())) };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") useUI.getState().setBrushStudioOpen(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  if (!open) return null;
  const close = () => useUI.getState().setBrushStudioOpen(false);

  /** Aplica uma mudança: cria a cópia se o pincel é nativo e converte a pressão antiga em dinâmica na 1ª vez. */
  const edit = (p: Partial<Brush> | ((b: Brush) => Partial<Brush>)) => {
    let b = getBrush(activeBrushId(useTool.getState()));
    if (isNativeBrush(b.id)) {
      b = duplicateBrush(b);
      if (orig.current) orig.current.copy = b.id;
      pickBrush(b.id);
    }
    let base: Brush = b;
    if (!b.dynamics) {
      // traz o comportamento antigo para os controles novos (mesma sensação, agora editável por curva)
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
    bump((v) => v + 1);
  };
  const tip: DabTip = { ...DEFAULT_TIP, roundness: brush.round ? 1 : 0.35, follow: !brush.round, ...brush.tip };
  const editTip = (p: Partial<DabTip>) => edit((b) => ({ tip: { ...b.tip, ...p } }));
  const editDyn = (k: DynParam, d: ParamDyn | undefined) => edit((b) => ({ dynamics: { ...b.dynamics, [k]: d } }));
  const dyn = brush.dynamics ?? {};
  const cfg = activeEngineCfg();
  const dab = brush.render === "dab" || ((brush.render ?? "auto") === "auto" && cfg.render === "dab");
  const needDab = !dab && <p className="hint bs-note">Esta opção vale no modo <b>Carimbos</b> (aba Ponta).</p>;

  const restore = () => {
    const o = orig.current;
    if (!o) return;
    if (o.copy) { deleteCustomBrush(o.copy); saveCustomBrushes(); pickBrush(o.brush.id); }
    else { registerBrush(o.brush); saveCustomBrushes(); }
    orig.current = { brush: o.brush };
    bump((v) => v + 1);
    useUI.getState().showToast("Pincel restaurado como estava ao abrir o estúdio.");
  };

  const shapeThumb = (s: TipShape) => tipCanvas(s, 0.9).toDataURL();

  const body = (): ReactNode => {
    switch (cat) {
      case "tip": return (
        <>
          <Chips label="Modo" value={dab ? "dab" : "ribbon"} options={[["dab", "Carimbos"], ["ribbon", "Fita lisa"]] as const} onChange={(v) => edit({ render: v })} />
          <p className="hint">Carimbos aceitam forma, textura, spray e rotação. A fita é um traço vetorial liso, ideal para caneta e escrita.</p>
          <div className="bs-shapes" role="radiogroup" aria-label="Forma da ponta">
            {TIP_SHAPES.map((s) => {
              const on = !tip.image && (tip.shape ?? "round") === s.id;
              return <button key={s.id} type="button" role="radio" aria-checked={on} className={on ? "bs-shape on" : "bs-shape"} title={s.label} onClick={() => editTip({ shape: s.id === "round" ? undefined : s.id, image: undefined })}><img src={shapeThumb(s.id)} alt="" /><span>{s.label}</span></button>;
            })}
            {tip.image && <button type="button" role="radio" aria-checked className="bs-shape on" title="Imagem"><span className="bs-img">Imagem</span><span>Imagem</span></button>}
            <button type="button" className="bs-shape add" onClick={() => tipFile.current?.click()} title="PNG: escuro ou opaco pinta"><span className="bs-img">+</span><span>Imagem…</span></button>
          </div>
          {needDab}
          <Slider label="Dureza da borda" value={tip.hardness} min={0} max={1} step={0.05} onChange={(v) => editTip({ hardness: v })} />
          <Slider label="Proporção" value={tip.roundness} min={0.05} max={1} step={0.01} onChange={(v) => editTip({ roundness: v })} hint="Menor = ponta achatada" />
          <Slider label="Ângulo" value={tip.angle} min={-180} max={180} step={1} fmt={(v) => `${v}°`} onChange={(v) => editTip({ angle: v })} />
          <div className="row">
            <Toggle on={!!tip.flipX} onChange={(v) => editTip({ flipX: v || undefined })}>Espelhar ↔</Toggle>
            <Toggle on={!!tip.flipY} onChange={(v) => editTip({ flipY: v || undefined })}>Espelhar ↕</Toggle>
            <Toggle on={!!tip.flipRandom} onChange={(v) => editTip({ flipRandom: v || undefined })}>Espelhar ao acaso</Toggle>
          </div>
        </>
      );
      case "size": return (
        <>
          <Slider label="Tamanho (× espessura)" value={brush.size} min={0.2} max={8} step={0.1} fmt={(v) => `${v.toFixed(1)}×`} onChange={(v) => edit({ size: v })} hint="A espessura da barra vezes isto é o tamanho MÁXIMO" />
          <DynControl title="Tamanho" param="size" dyn={dyn.size} minLabel="Tamanho mínimo" onChange={(d) => editDyn("size", d)} />
          <Slider label="Variação aleatória" value={tip.jitter} min={0} max={1} step={0.05} onChange={(v) => editTip({ jitter: v })} />
          <Slider label="Velocidade afina (mouse e dedo)" value={brush.simThinning} min={0} max={1} step={0.05} onChange={(v) => edit({ simThinning: v })} hint="Sem pressão, rápido = mais fino" />
          <Chips label="Afilamento" value={brush.taper === null ? "bar" : "fixed"} options={[["bar", "Da barra"], ["fixed", "Do pincel"]] as const} onChange={(v) => edit({ taper: v === "bar" ? null : brush.taper ?? 0.3 })} />
          {brush.taper !== null && (
            <>
              <Slider label="Afilar o fim" value={brush.taper} min={0} max={1} step={0.05} onChange={(v) => edit({ taper: v })} />
              <Slider label="Afilar o início" value={brush.taperStart ?? 0.5} min={0} max={1} step={0.05} onChange={(v) => edit({ taperStart: v })} hint="Fração do afilamento que vale no começo" />
            </>
          )}
          <Chips label="Pontas" value={brush.round ? "round" : "flat"} options={[["round", "Redondas"], ["flat", "Retas"]] as const} onChange={(v) => edit({ round: v === "round" })} />
        </>
      );
      case "spacing": return (
        <>
          {needDab}
          <Chips label="Medida" value={tip.spacingPx ? "px" : "pct"} options={[["pct", "% do tamanho"], ["px", "px fixo"]] as const} onChange={(v) => editTip({ spacingPx: v === "px" ? Math.max(1, Math.round(tip.spacing * t.width * brush.size * 2)) : undefined })} />
          {tip.spacingPx
            ? <Slider label="Espaçamento" value={tip.spacingPx} min={0.5} max={200} step={0.5} fmt={(v) => `${v} px`} onChange={(v) => editTip({ spacingPx: v })} />
            : <Slider label="Espaçamento" value={tip.spacing} min={0.01} max={2} step={0.01} onChange={(v) => editTip({ spacing: v })} hint="Distância entre carimbos em fração do diâmetro (acompanha o tamanho)" />}
          <p className="hint">Em %, o espaçamento acompanha o tamanho do carimbo e a densidade fica igual em traços finos e grossos.</p>
        </>
      );
      case "opacity": return (
        <>
          <Slider label="Opacidade" value={brush.opacity} min={0.05} max={1} step={0.01} onChange={(v) => edit({ opacity: v })} hint="Teto do traço inteiro: passar de novo no mesmo traço não escurece além disto" />
          <Slider label="Fluxo" value={tip.flow} min={0.01} max={1} step={0.01} onChange={(v) => editTip({ flow: v })} hint="Tinta de cada carimbo: baixo acumula aos poucos (aerógrafo)" />
          <p className="hint">Opacidade é o máximo do traço; fluxo é quanto cada carimbo deposita até chegar nele.</p>
          <DynControl title="Opacidade" param="opacity" dyn={dyn.opacity} minLabel="Opacidade mínima" onChange={(d) => editDyn("opacity", d)} />
          <DynControl title="Fluxo" param="flow" dyn={dyn.flow} minLabel="Fluxo mínimo" onChange={(d) => editDyn("flow", d)} />
          <label className="field bs-select">
            <span>Modo de mistura</span>
            <select value={brush.blend} onChange={(e) => edit({ blend: e.target.value as LayerBlend })}>
              {BLEND_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.modes.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>)}
            </select>
          </label>
          <p className="hint">Fora do Normal, cada carimbo se mistura com o que está embaixo (como pintar direto na camada).</p>
        </>
      );
      case "rotation": return (
        <>
          {needDab}
          <div className="row"><Toggle on={tip.follow} onChange={(v) => editTip({ follow: v })}>Ponta gira com o traço</Toggle></div>
          <Slider label="Giro aleatório" value={tip.rotRandom ?? 0} min={0} max={1} step={0.05} fmt={(v) => `±${Math.round(v * 180)}°`} onChange={(v) => editTip({ rotRandom: v })} />
          <DynControl title="Rotação" param="rotation" dyn={dyn.rotation} minLabel="" onChange={(d) => editDyn("rotation", d)} />
          <DynControl title="Proporção" param="roundness" dyn={dyn.roundness} minLabel="Proporção mínima" onChange={(d) => editDyn("roundness", d)} />
        </>
      );
      case "scatter": return (
        <>
          {needDab}
          <Slider label="Espalhar" value={tip.scatter ?? 0} min={0} max={6} step={0.1} fmt={(v) => (v ? `${v.toFixed(1)}×` : "não")} onChange={(v) => editTip({ scatter: v })} hint="Carimbos espalhados em volta do caminho (× raio)" />
          <Slider label="Carimbos por passo" value={tip.count ?? 1} min={1} max={16} step={1} fmt={(v) => `${v}`} onChange={(v) => editTip({ count: v })} />
          <DynControl title="Espalhar" param="scatter" dyn={dyn.scatter} minLabel="Espalhar mínimo" onChange={(d) => editDyn("scatter", d)} />
        </>
      );
      case "color": return (
        <>
          {needDab}
          <label className="field bs-color">
            <span>Segunda cor</span>
            <input type="color" value={tip.color2 ?? "#ffffff"} onChange={(e) => editTip({ color2: e.target.value })} />
            <span className="hint">A primeira é a cor escolhida na barra.</span>
          </label>
          <DynControl title="Mistura com a segunda cor" param="mix" dyn={dyn.mix} minLabel="" onChange={(d) => editDyn("mix", d)} />
          <DynControl title="Matiz" param="hue" dyn={dyn.hue} minLabel="" onChange={(d) => editDyn("hue", d)} />
          <h4 className="bs-sub">Variação aleatória por carimbo</h4>
          <Slider label="Matiz" value={tip.hueJ ?? 0} min={0} max={1} step={0.01} onChange={(v) => editTip({ hueJ: v })} />
          <Slider label="Saturação" value={tip.satJ ?? 0} min={0} max={1} step={0.01} onChange={(v) => editTip({ satJ: v })} />
          <Slider label="Brilho" value={tip.valJ ?? 0} min={0} max={1} step={0.01} onChange={(v) => editTip({ valJ: v })} />
        </>
      );
      case "dual": {
        const d = tip.dual;
        const setD = (p: Partial<DualTip>) => editTip({ dual: { ...DEFAULT_DUAL, ...tip.dual, ...p } });
        return (
          <>
            {needDab}
            <div className="row"><Toggle on={!!d} onChange={(v) => editTip({ dual: v ? { ...DEFAULT_DUAL } : undefined })}>Usar pincel duplo</Toggle></div>
            <p className="hint">Uma segunda ponta passa junto e recorta a primeira: só fica tinta onde as duas se encontram (giz, carvão, pincel seco).</p>
            {d && (
              <>
                <div className="bs-shapes" role="radiogroup" aria-label="Forma da segunda ponta">
                  {TIP_SHAPES.map((sh) => {
                    const on = !d.image && (d.shape ?? "round") === sh.id;
                    return <button key={sh.id} type="button" role="radio" aria-checked={on} className={on ? "bs-shape on" : "bs-shape"} title={sh.label} onClick={() => setD({ shape: sh.id === "round" ? undefined : sh.id, image: undefined })}><img src={shapeThumb(sh.id)} alt="" /><span>{sh.label}</span></button>;
                  })}
                </div>
                <Slider label="Tamanho" value={d.size} min={0.05} max={3} step={0.05} onChange={(v) => setD({ size: v })} hint="Em relação à ponta principal" />
                <Slider label="Dureza" value={d.hardness} min={0} max={1} step={0.05} onChange={(v) => setD({ hardness: v })} />
                <Slider label="Espaçamento" value={d.spacing} min={0.02} max={2} step={0.01} onChange={(v) => setD({ spacing: v })} />
                <Slider label="Espalhar" value={d.scatter} min={0} max={6} step={0.1} fmt={(v) => `${v.toFixed(1)}×`} onChange={(v) => setD({ scatter: v })} />
                <Slider label="Quantidade" value={d.count} min={1} max={12} step={1} fmt={(v) => `${v}`} onChange={(v) => setD({ count: v })} />
              </>
            )}
          </>
        );
      }
      case "paint": {
        const mc = tip.mixCanvas;
        return (
          <>
            {needDab}
            <Slider label="Bordas molhadas" value={tip.wet ?? 0} min={0} max={1} step={0.05} onChange={(v) => editTip({ wet: v || undefined })} hint="O miolo do carimbo fica mais claro que a borda (aquarela)" />
            <h4 className="bs-sub">Misturar com o que já está pintado</h4>
            <Slider label="Quanto pega do papel" value={mc?.amount ?? 0} min={0} max={1} step={0.01} onChange={(v) => editTip({ mixCanvas: v > 0 ? { persist: mc?.persist ?? 0.7, amount: v } : undefined })} hint="0% = só a cor do pincel; 100% = só a cor que já está embaixo" />
            {mc && <Slider label="Arrasto da cor" value={mc.persist} min={0} max={0.99} step={0.01} onChange={(v) => editTip({ mixCanvas: { ...mc, persist: v } })} hint="Alto = a cor pega no começo vai longe; baixo = troca logo pela cor de baixo" />}
            <p className="hint">A cor lida fica guardada no traço: ele sai igual ao reabrir o arquivo. Na prévia ao lado a mistura não aparece (não há papel embaixo).</p>
            <h4 className="bs-sub">Pontas de pintura</h4>
            <p className="hint">Na aba Ponta: <b>Cerdas</b> (com “Ponta gira com o traço”), <b>Giz</b>, <b>Respingo</b> e <b>Folha</b>.</p>
          </>
        );
      }
      case "org": return (
        <>
          <label className="field">
            <span>Nome</span>
            <input type="text" maxLength={48} value={brush.label} onChange={(e) => edit({ label: e.target.value.slice(0, 48) || "Pincel" })} />
          </label>
          <label className="field">
            <span>Categoria</span>
            <input type="text" maxLength={40} list="bs-groups" value={brush.group ?? ""} placeholder="Sem categoria" onChange={(e) => edit({ group: e.target.value.slice(0, 40) || undefined })} />
            <datalist id="bs-groups">{[...new Set(listBrushes().map((b) => b.group).filter((g): g is string => !!g))].map((g) => <option key={g} value={g} />)}</datalist>
          </label>
          <label className="field">
            <span>Dica</span>
            <input type="text" maxLength={200} value={brush.hint} placeholder="Para que serve este pincel" onChange={(e) => edit({ hint: e.target.value.slice(0, 200) })} />
          </label>
          <p className="hint">Os pincéis aparecem agrupados pela categoria na lista. Para levar a outro computador, use “Exportar” no painel de pincéis.</p>
        </>
      );
      case "texture": {
        const tx = brush.texture;
        const setTx = (p: Partial<NonNullable<Brush["texture"]>>) => edit((b) => ({ texture: { id: "gen:grain", scale: 1, density: 0.6, ...b.texture, ...p } }));
        const custom = tx && !tx.id.startsWith("gen:") ? tx.id : null;
        return (
          <>
            {needDab}
            <div className="row" role="radiogroup" aria-label="Textura">
              <button type="button" role="radio" aria-checked={!tx} className={!tx ? "chip sm on" : "chip sm"} onClick={() => edit({ texture: undefined })}>Nenhuma</button>
              {GEN_TEXTURES.map((g) => <button key={g.id} type="button" role="radio" aria-checked={tx?.id === g.id} className={tx?.id === g.id ? "chip sm on" : "chip sm"} onClick={() => setTx({ id: g.id })}>{g.label}</button>)}
              {custom && <button type="button" role="radio" aria-checked className="chip sm on">Imagem</button>}
              <button type="button" className="chip sm" onClick={() => texFile.current?.click()}>Imagem…</button>
            </div>
            {tx && (
              <>
                <Slider label="Escala" value={tx.scale} min={0.1} max={6} step={0.05} fmt={(v) => `${v.toFixed(2)}×`} onChange={(v) => setTx({ scale: v })} />
                <Slider label="Intensidade" value={tx.density} min={0} max={1} step={0.01} onChange={(v) => setTx({ density: v })} />
                <Slider label="Rotação" value={tx.rotation ?? 0} min={-180} max={180} step={1} fmt={(v) => `${v}°`} onChange={(v) => setTx({ rotation: v || undefined })} />
                <div className="row"><Toggle on={!!tx.invert} onChange={(v) => setTx({ invert: v || undefined })}>Inverter</Toggle></div>
              </>
            )}
            <p className="hint">A textura fica presa ao papel: o grão não anda junto com o traço.</p>
          </>
        );
      }
      case "stab": {
        const own = brush.stab;
        return (
          <>
            <div className="row" role="radiogroup" aria-label="Estabilizador">
              <span className="rowlabel">Estabilizador</span>
              <button type="button" role="radio" aria-checked={!own} className={!own ? "chip sm on" : "chip sm"} onClick={() => edit({ stab: undefined })}>Do motor</button>
              {STABILIZERS.map((s) => <button key={s.id} type="button" role="radio" aria-checked={own?.mode === s.id} title={s.hint} className={own?.mode === s.id ? "chip sm on" : "chip sm"} onClick={() => edit({ stab: { mode: s.id as Stabilizer, level: own?.level ?? 0.4 } })}>{s.label}</button>)}
            </div>
            {own
              ? <Slider label="Força" value={own.level} min={0} max={1} step={0.01} onChange={(v) => edit({ stab: { ...own, level: v } })} />
              : <Slider label="Reforço sobre o motor" value={brush.streamline} min={0} max={1} step={0.05} onChange={(v) => edit({ streamline: v })} />}
            <Slider label="Suavizar o caminho" value={brush.smoothing} min={0} max={1} step={0.05} onChange={(v) => edit({ smoothing: v })} hint="Tira o serrilhado depois, sem atrasar a ponta" />
            <p className="hint">Teste na área ao lado: o estabilizador vale no quadro (a área de teste mostra o traço cru).</p>
          </>
        );
      }
    }
  };

  const strokes = live ? [...pad, live] : pad;
  return (
    <div className="modal-backdrop bs-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="panel bstudio" role="dialog" aria-label="Estúdio do pincel">
        <header className="bs-head">
          <input className="bs-name" type="text" maxLength={48} value={brush.label} aria-label="Nome do pincel"
            onChange={(e) => edit({ label: e.target.value.slice(0, 48) || "Pincel" })} />
          {isNativeBrush(brush.id) && <span className="hint">Pincel nativo: a primeira mudança cria uma cópia sua.</span>}
          <span className="bs-grow" />
          <button type="button" className="chip sm" onClick={restore} disabled={!orig.current || (orig.current.brush === brush && !orig.current.copy)}>Desfazer alterações</button>
          <button type="button" className="chip sm on" onClick={close}>Concluir</button>
        </header>
        <div className="bs-main">
          <nav className="bs-nav" aria-label="Categorias">
            {CATS.map((c) => <button key={c.id} type="button" className={cat === c.id ? "on" : ""} aria-current={cat === c.id} onClick={() => setCat(c.id)}>{c.label}</button>)}
          </nav>
          <section className="bs-body" aria-label={CATS.find((c) => c.id === cat)?.label}>{body()}</section>
          <aside className="bs-side">
            <StrokeCanvas brush={brush} strokes={[previewPoints(300, 110)]} width={300} height={110} label="Prévia do pincel" />
            <div className="bs-pad-head"><span>Área de teste</span><button type="button" className="chip sm" onClick={() => setPad([])} disabled={!pad.length}>Limpar</button></div>
            <StrokeCanvas brush={brush} strokes={strokes} width={300} height={220} label="Área de teste: desenhe aqui" onStroke={(pts, done) => {
              if (!pts) { setLive(null); return; }
              if (done) { setPad((p) => [...p.slice(-30), pts]); setLive(null); } else setLive(pts);
            }} />
          </aside>
        </div>
        <input ref={tipFile} type="file" accept="image/png,image/webp,image/jpeg" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.currentTarget.value = "";
          if (!f) return;
          const id = await loadImageAsset(f, "tip");
          if (id) editTip({ image: id, shape: undefined }); else useUI.getState().showToast("Não foi possível ler a imagem.");
        }} />
        <input ref={texFile} type="file" accept="image/png,image/webp,image/jpeg" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.currentTarget.value = "";
          if (!f) return;
          const id = await loadImageAsset(f, "tex");
          if (id) edit((b) => ({ texture: { scale: 1, density: 0.6, ...b.texture, id } })); else useUI.getState().showToast("Não foi possível ler a imagem.");
        }} />
      </div>
    </div>
  );
}
