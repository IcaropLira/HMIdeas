// Editor de curva de sensor (0.30): modelos prontos + pontos arrastáveis. Clique na área para pôr um ponto,
// arraste para mover, toque duplo num ponto do meio para tirar. Mexer em qualquer ponto vira "Personalizada".
import { PointerEvent as RPointerEvent, useRef } from "react";
import { CURVE_PRESETS, CurveSpec, evalCurve } from "../core/dynamics";

interface Props {
  curve: CurveSpec;
  onChange: (c: CurveSpec) => void;
  /** Rótulos dos eixos (entrada → saída). */
  xLabel?: string;
  yLabel?: string;
}

const S = 132, PAD = 8;
const toPx = (x: number, y: number) => [PAD + x * (S - 2 * PAD), S - PAD - y * (S - 2 * PAD)] as const;

/** Pontos editáveis da curva: os próprios (personalizada) ou amostras do modelo. */
function editablePts(c: CurveSpec): [number, number][] {
  if (c.preset === "custom" && c.pts && c.pts.length >= 2) return c.pts.map((p) => [p[0], p[1]]);
  const plain = { ...c, invert: false, lo: undefined, hi: undefined };
  return [0, 0.25, 0.5, 0.75, 1].map((x) => [x, evalCurve(plain, x)]);
}

export function CurveEditor({ curve, onChange, xLabel = "Sensor", yLabel = "Efeito" }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const pts = editablePts(curve);

  const at = (e: RPointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * S, y = ((e.clientY - r.top) / r.height) * S;
    const v = Math.max(0, Math.min(1, (S - PAD - y) / (S - 2 * PAD)));
    // pontos guardados antes da inversão
    return [Math.max(0, Math.min(1, (x - PAD) / (S - 2 * PAD))), curve.invert ? 1 - v : v] as [number, number];
  };
  const commit = (next: [number, number][]) => onChange({ ...curve, preset: "custom", pts: next });

  const down = (e: RPointerEvent<SVGSVGElement>) => {
    const [x, y] = at(e);
    // ponto mais próximo (em px) ou um novo
    let best = -1, bd = 12;
    pts.forEach((p, i) => { const [px, py] = toPx(p[0], p[1]); const [qx, qy] = toPx(x, y); const d = Math.hypot(px - qx, py - qy); if (d < bd) { bd = d; best = i; } });
    let next = pts;
    if (best < 0) {
      if (pts.length >= 12) return;
      next = [...pts, [x, y] as [number, number]].sort((a, b) => a[0] - b[0]);
      best = next.findIndex((p) => p[0] === x && p[1] === y);
      commit(next);
    }
    drag.current = best;
    svg.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const i = drag.current;
    if (i === null) return;
    const [x, y] = at(e);
    const next = pts.map((p) => [p[0], p[1]] as [number, number]);
    const last = next.length - 1;
    // as pontas só sobem/descem; os do meio ficam entre os vizinhos
    const lo = i === 0 ? 0 : next[i - 1][0] + 0.01, hi = i === last ? 1 : next[i + 1][0] - 0.01;
    next[i] = [i === 0 ? 0 : i === last ? 1 : Math.max(lo, Math.min(hi, x)), y];
    commit(next);
  };
  const up = () => { drag.current = null; };
  const dbl = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = svg.current!.getBoundingClientRect();
    const x = (((e.clientX - r.left) / r.width) * S - PAD) / (S - 2 * PAD);
    const i = pts.findIndex((p, k) => k > 0 && k < pts.length - 1 && Math.abs(p[0] - x) < 0.06);
    if (i > 0) commit(pts.filter((_, k) => k !== i));
  };

  let d = "";
  for (let i = 0; i <= 48; i++) { const x = i / 48; const [px, py] = toPx(x, evalCurve(curve, x)); d += `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`; }

  return (
    <div className="curve-ed">
      <svg ref={svg} viewBox={`0 0 ${S} ${S}`} className="curve-svg" role="img" aria-label="Curva do sensor"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={dbl}>
        <rect x={PAD} y={PAD} width={S - 2 * PAD} height={S - 2 * PAD} className="curve-bg" />
        {[0.25, 0.5, 0.75].map((g) => { const [gx] = toPx(g, 0); const [, gy] = toPx(0, g); return <g key={g} className="curve-grid"><line x1={gx} y1={PAD} x2={gx} y2={S - PAD} /><line x1={PAD} y1={gy} x2={S - PAD} y2={gy} /></g>; })}
        <path d={d} className="curve-line" />
        {curve.preset === "custom" && pts.map((p, i) => { const [px, py] = toPx(p[0], curve.invert ? 1 - p[1] : p[1]); return <circle key={i} cx={px} cy={py} r={4} className="curve-pt" />; })}
        <text x={S - PAD} y={S - 1} textAnchor="end" className="curve-ax">{xLabel} →</text>
        <text x={2} y={PAD - 1} className="curve-ax">{yLabel}</text>
      </svg>
      <div className="curve-side">
        <select value={curve.preset} onChange={(e) => {
          const preset = e.target.value as CurveSpec["preset"];
          onChange(preset === "custom" ? { ...curve, preset, pts: editablePts(curve) } : { ...curve, preset, pts: undefined });
        }} aria-label="Modelo da curva">
          {CURVE_PRESETS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={!!curve.invert} onChange={(e) => onChange({ ...curve, invert: e.target.checked || undefined })} /> Inverter</label>
        <label className="mini-range"><span>Entrada mín.</span><input type="range" min={0} max={0.9} step={0.05} value={curve.lo ?? 0} onChange={(e) => onChange({ ...curve, lo: +e.target.value || undefined })} /></label>
        <label className="mini-range"><span>Entrada máx.</span><input type="range" min={0.1} max={1} step={0.05} value={curve.hi ?? 1} onChange={(e) => onChange({ ...curve, hi: +e.target.value < 1 ? +e.target.value : undefined })} /></label>
      </div>
    </div>
  );
}
