// Painéis no estilo do Clip Studio Paint (0.21): Subferramenta, Tamanho do pincel, Roda de cores e Propriedades da camada.
// Servem a qualquer área de trabalho; a área "Clip Studio" os arruma como no CSP.
import { PointerEvent as RPointerEvent, ReactNode, useEffect, useRef } from "react";
import { applyColor } from "../core/actions";
import { Brush, getBrush, isNativeBrush } from "../core/brushes";
import { useBrushLib } from "../core/brushLibrary";
import { defaultParam } from "../core/dynamics";
import { DEFAULT_TIP, DabTip } from "../core/engine";
import { useUI } from "../core/ui";
import { GEN_TEXTURES } from "../render/tipShapes";
import { BrushRows, FolderTabs, importFiles, previewInk, useFollowActiveFolder } from "./BrushLibraryUI";
import { deleteBrush, duplicateIntoFolder, editActiveBrush } from "./brushEdit";
import { Icon } from "./Icon";
import { PropsPanel } from "./PanelViews";
import { hexToHsv, hsvToHex } from "../core/color";
import { activeLayerId, patchLayer, useLayerUI } from "../core/layers";
import { LAYER_COLORS, SHAPE_TYPES } from "../core/model";
import { ERASER_MODES, activeBrushId, activeEngineCfg, pickBrush, selectActivePage, useDoc, useTool } from "../core/store";
import { BrushPreview } from "./BrushPreview";
import * as LA from "./layerActions";
import { toggleClip } from "./layerActions";

// ---------------- Subferramenta ----------------

const SHAPE_LABEL: Record<string, string> = { rect: "Retângulo", ellipse: "Elipse", diamond: "Losango", line: "Linha", arrow: "Seta" };

export function SubToolsPanel() {
  const t = useTool();
  const lib = useBrushLib((s) => s.lib);
  useFollowActiveFolder();
  const fileRef = useRef<HTMLInputElement>(null);
  const row = (key: string, label: string, on: boolean, run: () => void, extra?: JSX.Element) => (
    <button key={key} role="radio" aria-checked={on} className={on ? "st-row on" : "st-row"} onClick={run}>
      {extra}<span>{label}</span>
    </button>
  );
  const brushTool = t.tool === "pen" || t.tool === "eraser" || t.tool === "blur";
  if (brushTool) {
    // a mesma biblioteca (com pastas) serve à caneta, à borracha e ao desfocar; cada uma lembra o seu pincel (`pickBrush`)
    const folder = lib.folders.find((f) => f.id === lib.active) ?? lib.folders[0];
    const cur = getBrush(activeBrushId(t));
    const modes = t.tool === "eraser"
      ? ERASER_MODES.map(([id, label]) => ({ id, label, on: t.eraserMode === id, run: () => t.set({ eraserMode: id }) }))
      : t.tool === "blur"
        ? [{ id: "blur", label: "Desfocar", on: t.blurMode === "blur", run: () => t.set({ blurMode: "blur" }) }, { id: "smudge", label: "Esfumar", on: t.blurMode === "smudge", run: () => t.set({ blurMode: "smudge" }) }]
        : null;
    return (
      <div className="subtools lib" aria-label="Subferramenta">
        {modes && (
          <div className="st-modes" role="radiogroup" aria-label="Modo">
            {modes.map((m) => <button key={m.id} role="radio" aria-checked={m.on} className={m.on ? "st-mode on" : "st-mode"} onClick={m.run}>{m.label}</button>)}
          </div>
        )}
        <FolderTabs />
        {folder && <BrushRows folder={folder} />}
        <div className="st-foot" role="toolbar" aria-label="Ações da biblioteca">
          <button className="st-fb" title="Editar o pincel no estúdio" aria-label="Editar pincel" onClick={() => useUI.getState().setBrushStudioOpen(true)}>
            <Icon size={16}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></Icon>
          </button>
          <span className="st-fill" />
          <button className="st-fb" title="Importar pincéis para esta pasta (.sut ou .json)" aria-label="Importar pincéis" onClick={() => fileRef.current?.click()}>
            <Icon size={16}><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" /><path d="M4 16v2.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V16" /></Icon>
          </button>
          <button className="st-fb" title={`Duplicar “${cur.label}”`} aria-label="Duplicar pincel" onClick={() => { const c = duplicateIntoFolder(cur); pickBrush(c.id); }}>
            <Icon size={16}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5.5A1.5 1.5 0 0014.5 4h-9A1.5 1.5 0 004 5.5v9A1.5 1.5 0 005.5 16H8" /></Icon>
          </button>
          <button className="st-fb" title={isNativeBrush(cur.id) ? "Pincel nativo: não pode ser excluído" : `Excluir “${cur.label}”`} aria-label="Excluir pincel" disabled={isNativeBrush(cur.id)}
            onClick={() => { const name = cur.label; if (deleteBrush(cur.id)) useUI.getState().showToast(`“${name}” excluído.`); }}>
            <Icon size={16}><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" /></Icon>
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json,.sut" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.currentTarget.value = ""; void importFiles(f, folder?.id); }} />
        </div>
      </div>
    );
  }
  let body: JSX.Element;
  if (t.tool === "select" || t.tool === "lasso") {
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

// ---------------- Propriedades da ferramenta ----------------

/** Linha compacta: rótulo + barra + número (com setas) + botão de dinâmica opcional, como nos programas de pintura. */
function PropRow({ label, value, min, max, step = 1, onChange, unit = "", log, dyn, onDyn, dynLabel, disabled }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string; log?: boolean;
  dyn?: boolean; onDyn?: () => void; dynLabel?: string; disabled?: boolean;
}) {
  const toS = (v: number) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
  const fromS = (k: number) => (log ? min * Math.pow(max / min, k) : min + k * (max - min));
  const round = (v: number) => Math.round(v / step) * step;
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const shown = step < 1 ? +value.toFixed(step < 0.1 ? 2 : 1) : Math.round(value);
  return (
    <div className={disabled ? "tp-row off" : "tp-row"}>
      <label className="tp-lab">
        <span className="tp-label">{label}</span>
        <input className="tp-range" type="range" min={0} max={1} step={0.001} value={toS(clamp(value))} disabled={disabled} aria-label={label}
          onChange={(e) => onChange(clamp(round(fromS(+e.target.value))))} />
      </label>
      <input className="tp-num" type="number" min={min} max={max} step={step} value={shown} disabled={disabled} aria-label={`${label} (valor)`}
        onChange={(e) => { const v = +e.target.value; if (Number.isFinite(v)) onChange(clamp(v)); }} />
      <span className="tp-unit">{unit}</span>
      {onDyn ? (
        <button className={dyn ? "tp-dyn on" : "tp-dyn"} aria-pressed={!!dyn} title={dynLabel} aria-label={dynLabel} onClick={onDyn}>
          <Icon size={13}><path d="M4 18c3 0 4-12 8-12s5 12 8 12" /></Icon>
        </button>
      ) : <span className="tp-dyn-sp" />}
    </div>
  );
}

const pressureOn = (b: Brush, k: "size" | "opacity" | "flow") => !!b.dynamics?.[k]?.on || (k === "size" && !b.dynamics && b.thinning > 0) || (k === "opacity" && !b.dynamics && (b.pressureOpacity ?? 0) > 0);

export function ToolPropsPanel() {
  const t = useTool();
  useBrushLib((s) => s.rev);
  const brushTool = t.tool === "pen" || t.tool === "eraser" || t.tool === "blur";
  if (!brushTool) return <PropsPanel />;
  const b = getBrush(activeBrushId(t));
  const cfg = activeEngineCfg();
  const dab = b.render === "dab" || ((b.render ?? "auto") === "auto" && cfg.render === "dab");
  const tip: DabTip = { ...DEFAULT_TIP, roundness: b.round ? 1 : 0.35, follow: !b.round, ...b.tip };
  const blurring = t.tool === "blur", erasing = t.tool === "eraser";
  const size = blurring ? t.blurSize : erasing ? t.eraserSize : t.width * b.size;
  const setSize = (v: number) => (blurring ? t.set({ blurSize: Math.max(4, v) }) : erasing ? t.set({ eraserSize: Math.max(4, v) }) : t.set({ width: Math.round((v / b.size) * 100) / 100 }));
  const toggleDyn = (k: "size" | "opacity" | "flow") => editActiveBrush((x) => {
    const on = pressureOn(x, k);
    return { dynamics: { ...x.dynamics, [k]: on ? { ...(x.dynamics?.[k] ?? defaultParam(k)), on: false } : { ...defaultParam(k), ...x.dynamics?.[k], on: true, sensor: "pressure" } } };
  });
  const editTip = (p: Partial<DabTip>) => editActiveBrush((x) => ({ tip: { ...x.tip, ...p } }));
  const tex = b.texture;
  const texOptions = [...GEN_TEXTURES.map((g) => [g.id, g.label] as const), ...(tex && !tex.id.startsWith("gen:") ? [[tex.id, "Do pincel"] as const] : [])];
  return (
    <div className="toolprops">
      <div className="tp-head" title={b.hint}>
        <span className="tp-name">{b.label}</span>
        <span className="tp-prev"><BrushPreview brush={b} color={previewInk(t.tool === "pen" ? t.color : "#8A8F98")} width={Math.min(t.width, 6)} sens={t.pressureSens} taper={t.taper} opacity={t.opacity} cfg={cfg} w={220} h={34} /></span>
        {isNativeBrush(b.id) && <span className="tp-lock" title="Pincel nativo: a primeira mudança cria uma cópia sua"><Icon size={12}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></Icon></span>}
      </div>
      <PropRow label="Tamanho do pincel" value={size} min={0.5} max={500} step={0.1} log unit="px" onChange={setSize} dyn={pressureOn(b, "size")} onDyn={() => toggleDyn("size")} dynLabel="Tamanho pela pressão" />
      {blurring
        ? <PropRow label="Força" value={t.blurStrength * 100} min={5} max={100} unit="%" onChange={(v) => t.set({ blurStrength: v / 100 })} />
        : <PropRow label="Opacidade" value={t.opacity * 100} min={5} max={100} unit="%" onChange={(v) => t.set({ opacity: v / 100 })} dyn={pressureOn(b, "opacity")} onDyn={() => toggleDyn("opacity")} dynLabel="Opacidade pela pressão" />}
      <PropRow label="Densidade do pincel" value={(tip.flow ?? 1) * 100} min={1} max={100} unit="%" disabled={!dab} onChange={(v) => editTip({ flow: v / 100 })} dyn={pressureOn(b, "flow")} onDyn={dab ? () => toggleDyn("flow") : undefined} dynLabel="Densidade pela pressão" />
      <PropRow label="Espessura" value={(tip.roundness ?? 1) * 100} min={5} max={100} unit="%" disabled={!dab} onChange={(v) => editTip({ roundness: v / 100 })} />
      <PropRow label="Ângulo" value={tip.angle ?? 0} min={-180} max={180} unit="°" disabled={!dab} onChange={(v) => editTip({ angle: v })} />
      <PropRow label="Dureza" value={(tip.hardness ?? 1) * 100} min={0} max={100} unit="%" disabled={!dab} onChange={(v) => editTip({ hardness: v / 100 })} />
      <PropRow label="Espaçamento" value={(tip.spacing ?? 0.1) * 100} min={1} max={200} unit="%" disabled={!dab} onChange={(v) => editTip({ spacing: v / 100 })} />
      <div className="tp-row">
        <span className="tp-lab"><span className="tp-label">Textura</span></span>
        <select className="tp-sel" value={tex?.id ?? ""} aria-label="Textura do papel" onChange={(e) => editActiveBrush((x) => ({ texture: e.target.value ? { scale: 1, density: 0.6, ...x.texture, id: e.target.value } : undefined }))}>
          <option value="">Nenhuma</option>
          {texOptions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <span className="tp-dyn-sp" />
      </div>
      {tex && <PropRow label="Densidade da textura" value={tex.density * 100} min={0} max={100} unit="%" onChange={(v) => editActiveBrush((x) => ({ texture: { ...x.texture!, density: v / 100 } }))} />}
      {!blurring && <PropRow label="Estabilização" value={(t.smoothing / 0.9) * 100} min={0} max={100} unit="%" onChange={(v) => t.set({ smoothing: (v / 100) * 0.9 })} />}
      {!dab && <p className="hint tp-note">Densidade, espessura, ângulo e espaçamento valem quando o pincel usa carimbos (estúdio → Ponta).</p>}
      <div className="tp-foot">
        <button className="chip" onClick={() => useUI.getState().setBrushStudioOpen(true)}>Estúdio do pincel…</button>
      </div>
    </div>
  );
}

// ---------------- Tamanho do pincel ----------------

const SIZES = [0.7, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 17, 20, 25, 30, 40, 50, 60, 70, 80, 100, 120, 150, 200, 250, 300, 400, 500];

export function BrushSizePanel() {
  const t = useTool();
  const blurring = t.tool === "blur";
  const erasing = t.tool === "eraser" || blurring; // tamanho em px de tela, como a borracha
  const b = getBrush(t.brush);
  // a caneta guarda a espessura do controle (antes do multiplicador do pincel); aqui mostramos a efetiva
  const cur = blurring ? t.blurSize : erasing ? t.eraserSize : t.width * b.size;
  const pick = (v: number) => (blurring ? t.set({ blurSize: Math.max(4, v) }) : erasing ? t.set({ eraserSize: Math.max(4, v) }) : t.set({ width: Math.round((v / b.size) * 100) / 100 }));
  // o ponto cresce como a raiz do tamanho (cabe na célula até 500 px), igual ao painel dos programas de pintura
  const dot = (v: number) => Math.max(1.5, Math.min(30, Math.sqrt(v) * 2.6));
  return (
    <div className="brushsize" role="radiogroup" aria-label={erasing ? "Tamanho da borracha" : "Tamanho do pincel"}>
      {SIZES.map((v) => {
        const on = Math.abs(cur - v) < Math.max(0.05, v * 0.02);
        const d = dot(v);
        return (
          <button key={v} role="radio" aria-checked={on} className={on ? "bs-cell on" : "bs-cell"} onClick={() => pick(v)} title={`${v} px`}>
            <span className="bs-dotbox"><span className="bs-dot" style={{ width: d, height: d }} /></span>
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
  const idx = page.layers.indexOf(layer);
  // 0.30: modo e opacidade ficam no topo do painel Camadas (como nos programas de pintura); aqui, efeitos e cor da camada
  const fx = (on: boolean, label: string, title: string, run: () => void, icon: ReactNode, disabled = false) => (
    <button className={on ? "lp-fx on" : "lp-fx"} aria-pressed={on} title={title} aria-label={label} onClick={run} disabled={disabled}><Icon size={16}>{icon}</Icon></button>
  );
  return (
    <div className="layerprops">
      <div className="lp-name" title={layer.name}>{layer.name}</div>
      <div className="lp-row lp-fxrow" role="group" aria-label="Efeitos da camada">
        <span>Efeito</span>
        {fx(!!layer.clip, "Recortar na camada de baixo", "Recortar na camada de baixo (Ctrl+Alt+C)", () => toggleClip(layer.id), <><path d="M7 4v9a3 3 0 003 3h9" /><path d="M15 12l4 4-4 4" /></>, idx <= 0 && !layer.clip)}
        {fx(!!layer.mask, "Máscara", "Máscara: desenhe nela para esconder a camada de baixo", () => LA.addMask(), <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="12" cy="12" r="5" fill="currentColor" fillOpacity=".35" /></>)}
        {fx(!!layer.alphaLock, "Travar transparência", "Travar transparência: só pinta onde já há algo", () => LA.toggleAlphaLock(layer.id), <path d="M4 4h4v4H4zM12 4h4v4h-4zM8 8h4v4H8zM16 8h4v4h-4zM4 12h4v4H4zM12 12h4v4h-4zM8 16h4v4H8zM16 16h4v4h-4z" />)}
        {fx(!!layer.reference, "Camada de referência", "Camada de referência (o balde enxerga as linhas dela)", () => LA.toggleReference(layer.id), <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /></>)}
        {fx(layer.locked, "Travar camada", "Travar (não seleciona nem apaga)", () => edit({ locked: !layer.locked }), <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>)}
      </div>
      <div className="lp-row lp-colors" role="radiogroup" aria-label="Cor da camada">
        <span>Cor</span>
        <button className={!layer.color ? "lcol none on" : "lcol none"} aria-label="Sem cor" onClick={() => edit({ color: undefined })} />
        {LAYER_COLORS.map((c) => <button key={c.id} className={layer.color === c.id ? "lcol on" : "lcol"} style={{ background: c.hex }} aria-label={c.label} onClick={() => edit({ color: c.id })} />)}
      </div>
    </div>
  );
}
