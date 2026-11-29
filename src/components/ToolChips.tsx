// Itens da coluna de ferramentas da área Painting (0.30): quadrados de cor principal/secundária e barras verticais de
// tamanho do pincel e opacidade (como no rodapé da barra de ferramentas dos programas de pintura).
import { PointerEvent as RPointerEvent, useRef } from "react";
import { applyColor } from "../core/actions";
import { getBrush } from "../core/brushes";
import { activeBrushId, useTool } from "../core/store";

export function ColorChips({ onOpen }: { onOpen: () => void }) {
  const color = useTool((s) => s.color);
  const color2 = useTool((s) => s.color2);
  const swap = () => { const t = useTool.getState(); const a = t.color; applyColor(t.color2, { remember: false }); t.set({ color2: a }); };
  return (
    <div className="cchips" data-nodrag>
      <button className="cchip sub" style={{ background: color2 }} onClick={swap} title={`Cor secundária ${color2.toUpperCase()} — toque para trocar (X)`} aria-label="Cor secundária (trocar)" />
      <button className="cchip main" style={{ background: color }} onClick={onOpen} title={`Cor principal ${color.toUpperCase()} — abrir cores`} aria-label="Cor principal" />
      <button className="cchip-swap" onClick={swap} title="Trocar as cores (X)" aria-label="Trocar cor principal e secundária">
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 5V3.5h6M7 2l1.5 1.5L7 5M9.5 7v1.5h-6M5 10L3.5 8.5 5 7" /></svg>
      </button>
    </div>
  );
}

/** Barra vertical arrastável (o `<input type=range>` vertical não é igual em todos os webviews). */
function VSlider({ label, value, min, max, log, fmt, onChange }: { label: string; value: number; min: number; max: number; log?: boolean; fmt: (v: number) => string; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const toK = (v: number) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
  const fromK = (k: number) => (log ? min * Math.pow(max / min, k) : min + k * (max - min));
  const k = Math.max(0, Math.min(1, toK(value)));
  const at = (e: RPointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const kk = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    onChange(fromK(kk));
  };
  return (
    <div className="vsl" data-nodrag>
      <output className="vsl-val">{fmt(value)}</output>
      <div ref={ref} className="vsl-track" role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={+value.toFixed(2)} aria-orientation="vertical"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
        onPointerMove={(e) => { if (e.buttons) at(e); }}
        onKeyDown={(e) => {
          const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 0.03 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -0.03 : 0;
          if (d) { e.preventDefault(); onChange(fromK(Math.max(0, Math.min(1, k + d)))); }
        }}>
        <span className="vsl-fill" style={{ height: `${k * 100}%` }} />
        <span className="vsl-knob" style={{ bottom: `calc(${k * 100}% - 6px)` }} />
      </div>
    </div>
  );
}

export function ToolSliders() {
  const t = useTool();
  const blurring = t.tool === "blur", erasing = t.tool === "eraser";
  const b = getBrush(activeBrushId(t));
  const size = blurring ? t.blurSize : erasing ? t.eraserSize : t.width * getBrush(t.brush).size;
  const setSize = (v: number) => {
    const r = Math.round(v * 10) / 10;
    if (blurring) t.set({ blurSize: Math.max(4, r) });
    else if (erasing) t.set({ eraserSize: Math.max(4, r) });
    else t.set({ width: Math.round((r / getBrush(t.brush).size) * 100) / 100 });
  };
  return (
    <div className="tsliders" title={b.label}>
      <VSlider label="Tamanho do pincel" value={Math.max(0.5, size)} min={0.5} max={500} log fmt={(v) => (v < 10 ? v.toFixed(1) : String(Math.round(v)))} onChange={setSize} />
      {blurring
        ? <VSlider label="Força" value={t.blurStrength} min={0.05} max={1} fmt={(v) => `${Math.round(v * 100)}`} onChange={(v) => t.set({ blurStrength: v })} />
        : <VSlider label="Opacidade" value={t.opacity} min={0.05} max={1} fmt={(v) => `${Math.round(v * 100)}`} onChange={(v) => t.set({ opacity: Math.round(v * 100) / 100 })} />}
    </div>
  );
}
