// Painéis no estilo do Clip Studio Paint (0.21): Subferramenta, Tamanho do pincel, Roda de cores e Propriedades da camada.
// Servem a qualquer área de trabalho; a área "Clip Studio" os arruma como no CSP.
import { PointerEvent as RPointerEvent, useEffect, useRef } from "react";
import { applyColor } from "../core/actions";
import { getBrush, listBrushes } from "../core/brushes";
import { hexToHsv, hsvToHex } from "../core/color";
import { activeLayerId, patchLayer, useLayerUI } from "../core/layers";
import { BLEND_GROUPS, LAYER_COLORS, LayerBlend, SHAPE_TYPES } from "../core/model";
import { ERASER_MODES, activeBrushId, activeEngineCfg, pickBrush, selectActivePage, useDoc, useTool, useView } from "../core/store";
import { BrushPreview } from "./BrushPreview";
import { toggleClip } from "./layerActions";

// ---------------- Subferramenta ----------------

const SHAPE_LABEL: Record<string, string> = { rect: "Retângulo", ellipse: "Elipse", diamond: "Losango", line: "Linha", arrow: "Seta" };

export function SubToolsPanel() {
  const t = useTool();
  const row = (key: string, label: string, on: boolean, run: () => void, extra?: JSX.Element) => (
    <button key={key} role="radio" aria-checked={on} className={on ? "st-row on" : "st-row"} onClick={run}>
      {extra}<span>{label}</span>
    </button>
  );
  let body: JSX.Element;
  // a mesma lista de pincéis serve à caneta e à borracha (cada uma lembra o seu; ver `pickBrush`)
  const brushList = () => {
    const cfg = activeEngineCfg();
    const cur = t.tool !== "eraser" || t.eraserMode === "brush" ? activeBrushId(t) : null; // borracha em outro modo: nenhum
    const groups = new Map<string, ReturnType<typeof listBrushes>>();
    for (const b of listBrushes()) { const g = b.group ?? "Pincéis"; if (!groups.has(g)) groups.set(g, []); groups.get(g)!.push(b); }
    return [...groups.entries()].map(([g, list]) => (
      <div key={g} className="st-group">
        <h4>{g}</h4>
        {list.map((b) => row(b.id, b.label, cur === b.id, () => pickBrush(b.id),
          <span className="st-prev"><BrushPreview brush={b} color={t.tool === "pen" ? t.color : "#8A8F98"} width={t.width} sens={t.pressureSens} taper={t.taper} opacity={t.opacity} cfg={cfg} /></span>))}
      </div>
    ));
  };
  if (t.tool === "pen") {
    body = <>{brushList()}</>;
  } else if (t.tool === "eraser") {
    body = (
      <>
        <div className="st-group">
          <h4>Modo</h4>
          {ERASER_MODES.filter(([id]) => id !== "brush").map(([id, label]) => row(id, label, t.eraserMode === id, () => t.set({ eraserMode: id })))}
        </div>
        {brushList()}
      </>
    );
  } else if (t.tool === "blur") {
    body = (
      <>
        <div className="st-group">
          <h4>Modo</h4>
          {row("blur", "Desfocar", t.blurMode === "blur", () => t.set({ blurMode: "blur" }))}
          {row("smudge", "Esfumar", t.blurMode === "smudge", () => t.set({ blurMode: "smudge" }))}
        </div>
        {brushList()}
      </>
    );
  } else if (t.tool === "select" || t.tool === "lasso") {
    body = <>{row("select", "Seleção retangular", t.tool === "select", () => t.setTool("select"))}{row("lasso", "Laço", t.tool === "lasso", () => t.setTool("lasso"))}</>;
  } else if ((SHAPE_TYPES as readonly string[]).includes(t.tool) || t.tool === "line" || t.tool === "arrow") {
    body = <>{[...SHAPE_TYPES, "line", "arrow"].map((id) => row(id, SHAPE_LABEL[id] ?? id, t.tool === id, () => t.setTool(id as typeof t.tool)))}</>;
  } else if (t.tool === "laser" || t.tool === "laserpen") {
    body = <>{row("laser", "Ponteiro laser", t.tool === "laser", () => t.setTool("laser"))}{row("laserpen", "Caneta laser", t.tool === "laserpen", () => t.setTool("laserpen"))}</>;
  } else {
    body = <p className="hint">Esta ferramenta não tem subferramentas.</p>;
  }
  return <div className="subtools" role="radiogroup" aria-label="Subferramenta">{body}</div>;
}

// ---------------- Tamanho do pincel ----------------

const SIZES = [0.7, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 17, 20, 25, 30, 40, 50, 60, 70, 80, 100, 120, 150, 200, 250, 300];

export function BrushSizePanel() {
  const t = useTool();
  const blurring = t.tool === "blur";
  const erasing = t.tool === "eraser" || blurring; // tamanho em px de tela, como a borracha
  const b = getBrush(t.brush);
  const zoom = useView((s) => s.camera.zoom);
  // a caneta guarda a espessura do controle (antes do multiplicador do pincel); aqui mostramos a efetiva
  const cur = blurring ? t.blurSize : erasing ? t.eraserSize : t.width * b.size;
  const pick = (v: number) => (blurring ? t.set({ blurSize: Math.max(4, v) }) : erasing ? t.set({ eraserSize: Math.max(4, v) }) : t.set({ width: Math.round((v / b.size) * 100) / 100 }));
  return (
    <div className="brushsize" role="radiogroup" aria-label={erasing ? "Tamanho da borracha" : "Tamanho do pincel"}>
      {SIZES.map((v) => {
        const on = Math.abs(cur - v) < Math.max(0.05, v * 0.02);
        const d = Math.max(2, Math.min(30, erasing ? v : v * zoom));
        return (
          <button key={v} role="radio" aria-checked={on} className={on ? "bs-cell on" : "bs-cell"} onClick={() => pick(v)} title={`${v} px`}>
            <span className="bs-dot" style={{ width: d, height: d }} />
            <small>{v}</small>
          </button>
        );
      })}
    </div>
  );
}

// ---------------- Roda de cores ----------------

const WHEEL = 200, RING = 18;

export function ColorWheelPanel() {
  const color = useTool((s) => s.color);
  const color2 = useTool((s) => s.color2);
  const hsv = hexToHsv(color);
  const ringRef = useRef<HTMLCanvasElement>(null);
  const sqRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<null | "ring" | "sq">(null);
  const hueRef = useRef(hsv.h);
  if (hsv.s > 0.01 && hsv.v > 0.01) hueRef.current = hsv.h; // cinza não tem matiz: guarda a última

  useEffect(() => {
    const c = ringRef.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, WHEEL, WHEEL);
    for (let a = 0; a < 360; a += 1) {
      g.beginPath();
      g.strokeStyle = `hsl(${a} 100% 50%)`;
      g.lineWidth = RING;
      g.arc(WHEEL / 2, WHEEL / 2, WHEEL / 2 - RING / 2, ((a - 90.6) * Math.PI) / 180, ((a - 89) * Math.PI) / 180);
      g.stroke();
    }
  }, []);
  const side = Math.floor((WHEEL - 2 * RING - 16) / Math.SQRT2);
  useEffect(() => {
    const c = sqRef.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    const base = hsvToHex({ h: hueRef.current, s: 1, v: 1 });
    const gx = g.createLinearGradient(0, 0, side, 0);
    gx.addColorStop(0, "#fff"); gx.addColorStop(1, base);
    g.fillStyle = gx; g.fillRect(0, 0, side, side);
    const gy = g.createLinearGradient(0, 0, 0, side);
    gy.addColorStop(0, "rgba(0,0,0,0)"); gy.addColorStop(1, "#000");
    g.fillStyle = gy; g.fillRect(0, 0, side, side);
  }, [hueRef.current, side]); // eslint-disable-line react-hooks/exhaustive-deps

  const at = (e: RPointerEvent, commit: boolean) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const cx = x - WHEEL / 2, cy = y - WHEEL / 2;
    const sq0 = (WHEEL - side) / 2;
    if (!drag.current) drag.current = Math.hypot(cx, cy) > WHEEL / 2 - RING - 4 ? "ring" : "sq";
    if (drag.current === "ring") {
      const h = ((Math.atan2(cy, cx) * 180) / Math.PI + 90 + 360) % 360;
      hueRef.current = h;
      applyColor(hsvToHex({ h, s: Math.max(hsv.s, 0.001), v: Math.max(hsv.v, 0.001) }), { commit, remember: false });
    } else {
      const s = Math.max(0, Math.min(1, (x - sq0) / side)), v = Math.max(0, Math.min(1, 1 - (y - sq0) / side));
      applyColor(hsvToHex({ h: hueRef.current, s, v }), { commit, remember: false });
    }
  };
  const hueA = ((hueRef.current - 90) * Math.PI) / 180, rr = WHEEL / 2 - RING / 2;
  const sq0 = (WHEEL - side) / 2;
  return (
    <div className="cwheel">
      <div className="cw-wheel" style={{ width: WHEEL, height: WHEEL }}
        onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = null; at(e, false); }}
        onPointerMove={(e) => { if (drag.current) at(e, false); }}
        onPointerUp={(e) => { if (drag.current) at(e, true); drag.current = null; }}
        role="application" aria-label="Roda de cores: anel = matiz, quadrado = saturação e brilho">
        <canvas ref={ringRef} width={WHEEL} height={WHEEL} />
        <canvas ref={sqRef} width={side} height={side} style={{ left: sq0, top: sq0 }} />
        <i className="cw-mark" style={{ left: WHEEL / 2 + Math.cos(hueA) * rr, top: WHEEL / 2 + Math.sin(hueA) * rr }} />
        <i className="cw-mark" style={{ left: sq0 + hsv.s * side, top: sq0 + (1 - hsv.v) * side }} />
      </div>
      <div className="cw-pair">
        <button className="cw-main" style={{ background: color }} title={`Cor principal ${color}`} aria-label="Cor principal" />
        <button className="cw-sub" style={{ background: color2 }} title={`Cor secundária ${color2} (toque para usar)`} aria-label="Cor secundária"
          onClick={() => { const t = useTool.getState(); const a = t.color; applyColor(t.color2, { remember: false }); t.set({ color2: a }); }} />
        <span className="cw-hex">{color.toUpperCase()}</span>
      </div>
    </div>
  );
}

// ---------------- Propriedades da camada ----------------

export function LayerPropsPanel() {
  const page = useDoc((s) => selectActivePage(s));
  useLayerUI((s) => s.active); // re-renderiza ao trocar de camada ativa
  const id = activeLayerId(page);
  const layer = page.layers.find((l) => l.id === id) ?? page.layers[0];
  const edit = (p: Parameters<typeof patchLayer>[2]) => useDoc.getState().editPage((pg) => patchLayer(pg, layer.id, p));
  return (
    <div className="layerprops">
      <div className="lp-name">{layer.name}</div>
      <label className="lp-row"><span>Mesclagem</span>
        <select value={layer.blend ?? "normal"} onChange={(e) => edit({ blend: e.target.value === "normal" ? undefined : (e.target.value as LayerBlend) })} aria-label="Modo de mesclagem">
          {BLEND_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.modes.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>)}
        </select>
      </label>
      <label className="lp-row"><span>Opacidade</span>
        <input type="range" min={0} max={1} step={0.01} value={layer.opacity} onChange={(e) => edit({ opacity: +e.target.value })} />
        <output>{Math.round(layer.opacity * 100)}%</output>
      </label>
      <div className="lp-row">
        <button className={layer.clip ? "chip on" : "chip"} aria-pressed={!!layer.clip} onClick={() => toggleClip(layer.id)}>Recortar na de baixo</button>
        <button className={layer.locked ? "chip on" : "chip"} aria-pressed={layer.locked} onClick={() => edit({ locked: !layer.locked })}>Travar</button>
      </div>
      <div className="lp-row lp-colors" role="radiogroup" aria-label="Cor da camada">
        <span>Cor</span>
        <button className={!layer.color ? "lcol none on" : "lcol none"} aria-label="Sem cor" onClick={() => edit({ color: undefined })} />
        {LAYER_COLORS.map((c) => <button key={c.id} className={layer.color === c.id ? "lcol on" : "lcol"} style={{ background: c.hex }} aria-label={c.label} onClick={() => edit({ color: c.id })} />)}
      </div>
    </div>
  );
}
