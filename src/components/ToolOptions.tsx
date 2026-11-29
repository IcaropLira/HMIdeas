// Opções contextuais da ferramenta ativa e da seleção. A mesma lógica aparece em dois formatos: "bar" (barra de opções
// embaixo do menu, uma linha) e "panel" (painel Propriedades, empilhado).
import { ERASER_MODES } from "../core/store";
import { EnginePicker } from "./EnginePicker";
import { FavPens } from "./FavPens";
import { CATEGORIES, ElCategory } from "../core/handwriting";
import { ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ARROW_HEADS, ArrowHead, HirakuElement, LineStyle, isLinear } from "../core/model";
import { activeEngineCfg, selectActivePage, useDoc, useSel, useTool } from "../core/store";
import { Brush, brushUse, getBrush, listBrushes } from "../core/brushes";
import { BrushPreview } from "./BrushPreview";
import { applyColor } from "../core/actions";
import { useGraphTool } from "../core/graphEdit";
import { selectedGroup, useGroupCtx, renameUnit } from "../core/groupActions";
import { groupMap } from "../core/groups";
import { useEdit } from "../core/textEdit";
import { showPanel } from "../core/workspace";
import { useUI } from "../core/ui";
import { TextBar, TextPanelBody } from "./TextControls";
import { Icon } from "./Icon";
import { runCommand, shortcutOf, withKey } from "./commands";
import { RULER_KINDS, RulerKind } from "../core/rulers";
import { LIQUIFY_MODES, type LiquifyMode } from "../core/warp";
import { clearRulers, removeRuler, updateRuler, useRulerUI } from "./rulerActions";

type Mode = "bar" | "panel";

const COLORS = ["#1B2233", "#2F4B8F", "#C8372D", "#2F7D5B", "#D98A1F", "#7B4FB5"];
const FILLS: (string | null)[] = [null, "#C9D6F2", "#F6D5D2", "#CFE8DB", "#F7E3BD", "#DDE1EA", "#FFFFFF"];

/** Pop-up preso a um botão, desenhado no <body> (a barra de opções rola e tem máscara de esmaecer, que cortaria o pop-up);
 *  fecha ao tocar fora ou com Esc (e devolve o foco ao botão). */
function usePop(width = 290) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!at) return;
    const off = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setAt(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAt(null); btn.current?.focus(); } };
    document.addEventListener("pointerdown", off, true);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esc); };
  }, [at]);
  const toggle = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(at ? null : { x: Math.max(8, Math.min(r.left, innerWidth - width - 8)), y: Math.min(r.bottom + 6, innerHeight - 120) });
  };
  return { at, ref, btn, toggle, close: () => setAt(null), style: at ? { left: at.x, top: at.y, width } : undefined };
}

const Chevron = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>;

/** Menu compacto da barra de opções: junta interruptores pouco usados num botão só (a barra fica numa linha). */
function MoreMenu({ label, active, children }: { label: string; active: number; children: ReactNode }) {
  const pop = usePop();
  return (
    <>
      <button ref={pop.btn} type="button" className={"chip ob-more" + (pop.at ? " open" : "")} aria-haspopup="true" aria-expanded={!!pop.at} onClick={pop.toggle}>
        {label}{active > 0 && <span className="ob-badge" aria-label={`${active} ligadas`}>{active}</span>}<Chevron />
      </button>
      {pop.at && createPortal(<div ref={pop.ref} className="ob-pop" role="group" aria-label={label} style={pop.style}>{children}</div>, document.body)}
    </>
  );
}

/** 0.29: o PINCEL é o que importa na hora de desenhar. Botão com a prévia do traço do pincel atual; abre a lista de
 *  pincéis com prévias (agrupados). O motor do traço fica no fim da lista, discreto, para quem quer mexer. */
function BrushPicker({ wide = false }: { wide?: boolean }) {
  const t = useTool();
  const pop = usePop(300);
  const cfg = activeEngineCfg();
  const b = getBrush(t.brush);
  const prev = (x: Brush) => <BrushPreview brush={x} color={t.color} width={t.width} sens={t.pressureSens} taper={t.taper} opacity={t.opacity} cfg={cfg} />;
  const groups = new Map<string, Brush[]>();
  for (const x of listBrushes()) { if (brushUse(x)) continue; /* borrachas e esfumar ficam na biblioteca */ const g = x.group ?? "Pincéis"; if (!groups.has(g)) groups.set(g, []); groups.get(g)!.push(x); }
  return (
    <>
      <button ref={pop.btn} type="button" className={"brush-btn" + (wide ? " wide" : "") + (pop.at ? " open" : "")} aria-haspopup="listbox" aria-expanded={!!pop.at}
        aria-label={`Pincel: ${b.label}`} title="Trocar de pincel" onClick={pop.toggle}>
        <span className="brush-btn-prev">{prev(b)}</span><span className="brush-btn-name">{b.label}</span><Chevron />
      </button>
      {pop.at && createPortal(
        <div ref={pop.ref} className="ob-pop brush-pop" style={pop.style}>
          <div className="brush-pop-list" role="listbox" aria-label="Pincéis">
            {[...groups.entries()].map(([g, list]) => (
              <div key={g} role="group" aria-label={g}>
                {groups.size > 1 && <div className="brush-pop-group">{g}</div>}
                {list.map((x) => (
                  <button key={x.id} role="option" aria-selected={x.id === b.id} className={x.id === b.id ? "brush-row on" : "brush-row"} onClick={() => { t.setBrush(x.id); pop.close(); }}>
                    <span className="brush-row-prev">{prev(x)}</span><span>{x.label}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="brush-pop-foot">
            <label className="brush-engine" title="Motor do traço: como a linha segue a mão (afeta só os próximos traços)">
              <span>Motor</span><EnginePicker compact />
            </label>
            <button className="ob-pop-item" onClick={() => { pop.close(); useUI.getState().setBrushStudioOpen(true); }}>Editar pincel…</button>
          </div>
        </div>, document.body)}
    </>
  );
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="ob-toggle" title={hint}>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Dica da ferramenta: um "i" com o texto no balão (antes era uma frase longa na barra). */
export function Hint({ children }: { children: ReactNode }) {
  const txt = typeof children === "string" ? children : Array.isArray(children) ? children.join("") : String(children ?? "");
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button type="button" className={"ob-info" + (at ? " on" : "")} aria-label={txt} title={txt} aria-expanded={!!at}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(at ? null : { x: Math.min(r.left, innerWidth - 300), y: r.bottom + 6 }); }}
        onBlur={() => setAt(null)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5h.01" /></svg>
      </button>
      {at && <div className="ob-balloon" role="tooltip" style={{ left: Math.max(8, at.x), top: at.y }}>{txt}</div>}
    </>
  );
}

/** Na barra de opções, rótulos conhecidos viram ícones (o nome fica na dica e no leitor de tela); `null` = sem rótulo
 *  (o próprio controle já diz o que é, como as amostras de cor). */
const BAR_ICON: Record<string, ReactNode | null> = {
  Cor: null,
  Espessura: <><path d="M4 6h16" strokeWidth="1.2" /><path d="M4 12h16" strokeWidth="2.4" /><path d="M4 18.5h16" strokeWidth="4" /></>,
  Tamanho: <><circle cx="7.5" cy="12" r="2.5" /><circle cx="16" cy="12" r="5" /></>,
  Opacidade: <><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 010 16z" fill="currentColor" stroke="none" /></>,
  Estabilizar: <><path d="M3 15c1.5-4 3 2 4.5-1.5S10 9 12 12" /><path d="M14 12h7" /></>,
  Força: <><path d="M4.5 17a7.5 7.5 0 1115 0" /><path d="M12 17l3.5-5" /></>,
  Contorno: <rect x="5" y="5" width="14" height="14" rx="2.5" />,
  Preenchimento: <rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor" fillOpacity=".45" />,
  Traço: <path d="M3.5 12h3M10.5 12h3M17.5 12h3" />,
  Tolerância: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /></>,
};

function Field({ label, children, mode }: { label: string; children: ReactNode; mode: Mode }) {
  if (mode === "panel") return <div className="pp-field"><div className="sec-title">{label}</div>{children}</div>;
  const ic = BAR_ICON[label];
  return (
    <div className="ob-field" title={ic === undefined ? undefined : label}>
      {ic === undefined ? <span className="ob-label">{label}</span>
        : ic && <span className="ob-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ic}</svg></span>}
      {children}
    </div>
  );
}

function Range({ value, min, max, step, onChange, fmt, label }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: (v: number) => string; label: string }) {
  return (
    <label className="ob-range">
      <span className="sr">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <output>{fmt(value)}</output>
    </label>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, ReactNode, string?][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l, tip]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? "seg-btn on" : "seg-btn"} onClick={() => onChange(v)} title={tip}>{l}</button>
      ))}
    </div>
  );
}

function Swatches({ value, onPick, list = COLORS, label, more }: { value: string | null; onPick: (c: string | null) => void; list?: (string | null)[]; label: string; more?: boolean }) {
  return (
    <div className="row tight" role="radiogroup" aria-label={label}>
      {list.map((c) => (
        <button key={String(c)} role="radio" aria-checked={(value ?? null)?.toUpperCase?.() === c?.toUpperCase() || value === c}
          aria-label={c ?? "Nenhum"} title={c ?? "Nenhum"}
          className={((value ?? null)?.toUpperCase?.() === c?.toUpperCase() || value === c ? "swatch sm on" : "swatch sm") + (c === null ? " none" : "")}
          style={c ? { background: c } : undefined} onClick={() => onPick(c)} />
      ))}
      {more && <button className="swatch sm more" onClick={() => showPanel("colors")} aria-label="Mais cores" title="Painel de cores" />}
    </div>
  );
}

const lineStyles: [LineStyle, ReactNode, string][] = [
  ["solid", <svg key="s" width="26" height="10"><path d="M2 5h22" stroke="currentColor" strokeWidth="2" /></svg>, "Contínuo"],
  ["dashed", <svg key="d" width="26" height="10"><path d="M2 5h22" stroke="currentColor" strokeWidth="2" strokeDasharray="5 3" /></svg>, "Tracejado"],
  ["dotted", <svg key="p" width="26" height="10"><path d="M2 5h22" stroke="currentColor" strokeWidth="2" strokeDasharray="0.1 4" strokeLinecap="round" /></svg>, "Pontilhado"],
];

/** Atualiza os selecionados com `fn` (um passo de desfazer). */
function patchSelection(fn: (e: HirakuElement) => HirakuElement | null) {
  const ids = new Set(useSel.getState().ids);
  const els = selectActivePage(useDoc.getState()).elements.filter((e) => ids.has(e.id));
  const out = els.map((e) => fn(e)).filter((e): e is HirakuElement => !!e && !els.includes(e));
  if (out.length) useDoc.getState().updateElements(out);
}

const headSel = (value: ArrowHead, onChange: (h: ArrowHead) => void, label: string) => (
  <select className="ob-select" value={value} onChange={(e) => onChange(e.target.value as ArrowHead)} aria-label={label}>
    {ARROW_HEADS.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
  </select>
);

/** Opções da FERRAMENTA (sem seleção). */
/** Filtro por tipo (laço/caixa/borracha): nenhum marcado = tudo. */
function CatFilter({ value, onChange, label }: { value: ElCategory[]; onChange: (v: ElCategory[]) => void; label: string }) {
  return (
    <div className="cat-filter" role="group" aria-label={label}>
      <button className={!value.length ? "chip on" : "chip"} aria-pressed={!value.length} onClick={() => onChange([])}>Tudo</button>
      {CATEGORIES.map((c) => {
        const on = value.includes(c.id);
        return <button key={c.id} className={on ? "chip on" : "chip"} aria-pressed={on} title={c.hint} onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}>{c.label}</button>;
      })}
    </div>
  );
}

export function ToolOptions({ mode }: { mode: Mode }) {
  const t = useTool();
  const graph = useGraphTool();
  const editing = useEdit((s) => !!s.session);
  const tool = t.tool;
  if (editing || tool === "text") return mode === "bar" ? <TextBar /> : <TextPanelBody />;

  if (tool === "pen") {
    return (
      <>
        {mode === "bar" ? <BrushPicker /> : <Field label="Pincel" mode={mode}><BrushPicker wide /></Field>}
        {mode === "panel" && <Field label="Favoritas" mode={mode}><FavPens /></Field>}{/* na barra só ocupava espaço; as favoritas também ficam na barra de ferramentas e no Acesso rápido */}
        <Field label="Cor" mode={mode}><Swatches label="Cor" value={t.color} onPick={(c) => c && applyColor(c, { remember: false })} more /></Field>
        <Field label="Espessura" mode={mode}><Range label="Espessura" value={t.width} min={1} max={14} step={0.5} onChange={(v) => t.set({ width: v })} fmt={(v) => `${v}`} /></Field>
        <Field label="Opacidade" mode={mode}><Range label="Opacidade" value={t.opacity} min={0.05} max={1} step={0.05} onChange={(v) => t.set({ opacity: v })} fmt={(v) => `${Math.round(v * 100)}%`} /></Field>
        <Field label="Estabilizar" mode={mode}><Range label="Estabilização" value={t.smoothing} min={0} max={0.9} step={0.05} onChange={(v) => t.set({ smoothing: v })} fmt={(v) => `${Math.round((v / 0.9) * 100)}%`} /></Field>
        {mode === "bar" ? (
          <MoreMenu label="Assistência" active={[t.recognize, t.holdShape, t.scribbleErase].filter(Boolean).length}>
            <Toggle on={t.recognize} onChange={(v) => t.set({ recognize: v })} label="Reconhecer formas" hint={withKey("Traços viram formas limpas", "tool.recognize")} />
            <Toggle on={t.holdShape} onChange={(v) => t.set({ holdShape: v })} label="Segurar no fim vira forma" hint="Pare a caneta meio segundo no fim do traço: vira linha, círculo, retângulo…" />
            <Toggle on={t.scribbleErase} onChange={(v) => t.set({ scribbleErase: v })} label="Rabisco apaga" hint="Rabisque em vai-e-vem por cima de algo para apagar" />
            <div className="mb-sep" />
            <button className="ob-pop-item" onClick={() => runCommand("view.zoomWriter")}>Janela de zoom<kbd>{shortcutOf("view.zoomWriter") ?? ""}</kbd></button>
          </MoreMenu>
        ) : (
          <>
          <button className={t.recognize ? "chip on" : "chip"} aria-pressed={t.recognize} onClick={() => t.set({ recognize: !t.recognize })} title={withKey("Reconhecer formas", "tool.recognize")}>Reconhecer formas</button>
          <button className={t.holdShape ? "chip on" : "chip"} aria-pressed={t.holdShape} onClick={() => t.set({ holdShape: !t.holdShape })} title="Pare a caneta no fim do traço por meio segundo: vira linha, círculo, retângulo…">Segurar = forma</button>
          <button className={t.scribbleErase ? "chip on" : "chip"} aria-pressed={t.scribbleErase} onClick={() => t.set({ scribbleErase: !t.scribbleErase })} title="Rabisque em vai-e-vem por cima de algo para apagar">Rabisco apaga</button>
          <button className="chip" onClick={() => runCommand("view.zoomWriter")} title={withKey("Janela de zoom para escrever", "view.zoomWriter")}>Janela de zoom</button>
          </>
        )}
        {mode === "panel" && <button className="chip" onClick={() => showPanel("brushes")}>Personalizar pincéis…</button>}
        {mode === "panel" && (
          <details className="pp-adv">
            <summary>Motor do traço</summary>
            <EnginePicker />
          </details>
        )}
      </>
    );
  }
  if (tool === "eraser") {
    return (
      <>
        <Field label="Pincel" mode={mode}>
          <select className="ob-select" aria-label="Pincel da borracha" value={t.eraserMode === "brush" ? t.eraserBrush : ""} onChange={(e) => e.target.value && t.set({ eraserBrush: e.target.value, eraserMode: "brush" })}>
            {t.eraserMode !== "brush" && <option value="">—</option>}
            {listBrushes().map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </Field>
        <Field label="Modo" mode={mode}><Seg label="Modo da borracha" value={t.eraserMode} onChange={(v) => t.set({ eraserMode: v })} options={ERASER_MODES.map(([v, l, h]) => [v, <svg key={v} width="26" height="20" viewBox="0 0 26 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-label={l}>{ERASER_ICON[v]}</svg>, `${l}: ${h}`])} /></Field>
        <Field label="Tamanho" mode={mode}><Range label="Tamanho" value={t.eraserSize} min={4} max={300} step={2} onChange={(v) => t.set({ eraserSize: v })} fmt={(v) => `${v}px`} /></Field>
        {(t.eraserMode === "brush" || t.eraserMode === "soft") && (
          <Field label="Força" mode={mode}><Range label="Força da borracha" value={t.eraserStrength} min={0.05} max={1} step={0.05} onChange={(v) => t.set({ eraserStrength: v })} fmt={(v) => `${Math.round(v * 100)}%`} /></Field>
        )}
        <button className={t.eraserPressure ? "chip on" : "chip"} aria-pressed={t.eraserPressure} onClick={() => t.set({ eraserPressure: !t.eraserPressure })}>Pressão muda o tamanho</button>
        <Field label="Apaga" mode={mode}><CatFilter label="O que a borracha apaga" value={t.eraserFilter} onChange={(v) => t.set({ eraserFilter: v })} /></Field>
      </>
    );
  }
  if (tool === "rect" || tool === "ellipse" || tool === "diamond") {
    return (
      <>
        <Field label="Contorno" mode={mode}><Swatches label="Cor do contorno" value={t.color} onPick={(c) => c && applyColor(c, { remember: false })} more /></Field>
        <Field label="Preenchimento" mode={mode}><Swatches label="Preenchimento" value={t.fill} list={FILLS} onPick={(c) => t.set({ fill: c })} /></Field>
        <Field label="Traço" mode={mode}><Seg label="Estilo do contorno" value={t.lineStyle} onChange={(v) => t.set({ lineStyle: v })} options={lineStyles} /></Field>
        <Field label="Espessura" mode={mode}><Range label="Espessura" value={t.width} min={1} max={14} step={0.5} onChange={(v) => t.set({ width: v })} fmt={(v) => `${v}`} /></Field>
        {tool === "rect" && <button className={t.rounded ? "chip on" : "chip"} aria-pressed={t.rounded} onClick={() => t.set({ rounded: !t.rounded })}>Cantos arredondados</button>}
      </>
    );
  }
  if (tool === "arrow" || tool === "line") {
    return (
      <>
        <Field label="Cor" mode={mode}><Swatches label="Cor" value={t.color} onPick={(c) => c && applyColor(c, { remember: false })} more /></Field>
        <Field label="Início" mode={mode}>{headSel(t.startHead, (h) => t.set({ startHead: h }), "Ponta inicial")}</Field>
        <Field label="Fim" mode={mode}>{headSel(t.endHead, (h) => t.set({ endHead: h }), "Ponta final")}</Field>
        <Field label="Traço" mode={mode}><Seg label="Estilo da linha" value={t.lineStyle} onChange={(v) => t.set({ lineStyle: v })} options={lineStyles} /></Field>
        <Field label="Forma" mode={mode}><Seg label="Forma da linha" value={t.curved ? "c" : "r"} onChange={(v) => t.set({ curved: v === "c" })} options={[["r", "Reta"], ["c", "Curva"]]} /></Field>
        <Field label="Espessura" mode={mode}><Range label="Espessura" value={t.width} min={1} max={14} step={0.5} onChange={(v) => t.set({ width: v })} fmt={(v) => `${v}`} /></Field>
      </>
    );
  }
  if (tool === "laser" || tool === "laserpen") {
    return (
      <>
        <Field label="Tipo" mode={mode}><Seg label="Tipo de laser" value={tool} onChange={(v) => t.setTool(v)} options={[["laser", "● Ponteiro"], ["laserpen", "✎ Caneta laser"]]} /></Field>
        <Field label="Cor" mode={mode}><Swatches label="Cor do laser" value={t.laserColor} list={["#FF3B30", "#FF9500", "#FFD60A", "#34C759", "#0A84FF", "#BF5AF2"]} onPick={(c) => c && t.set({ laserColor: c })} /></Field>
        {tool === "laser"
          ? <Field label="Rastro" mode={mode}><Range label="Rastro" value={t.laserTrail} min={0} max={2000} step={50} onChange={(v) => t.set({ laserTrail: v })} fmt={(v) => (v === 0 ? "só a bolinha" : `${(v / 1000).toFixed(2)} s`)} /></Field>
          : <Field label="Some em" mode={mode}><Range label="Some em" value={t.laserHold} min={300} max={10000} step={100} onChange={(v) => t.set({ laserHold: v })} fmt={(v) => `${(v / 1000).toFixed(1)} s`} /></Field>}
      </>
    );
  }
  if (tool === "vertex" || tool === "edge") {
    return (
      <>
        <button className={graph.directed ? "chip on" : "chip"} aria-pressed={graph.directed} onClick={() => graph.set({ directed: !graph.directed })}>Direcionada (seta)</button>
        <button className={graph.weighted ? "chip on" : "chip"} aria-pressed={graph.weighted} onClick={() => graph.set({ weighted: !graph.weighted })}>Ponderada (peso)</button>
        <Hint>{tool === "vertex" ? "Toque no vazio cria (1, 2, 3…); arraste de um vértice para ligar. Tab no vértice cria um vizinho." : "Arraste de um vértice a outro; soltar no vazio cria um vértice."} Com Selecionar: Shift+arrastar de um vértice = aresta dirigida, Ctrl+Shift = não dirigida.</Hint>
      </>
    );
  }
  if (tool === "mindmap" || tool === "frame") {
    return (
      <>
        <Hint>{tool === "mindmap" ? "Clique no vazio = novo mapa; num nó = filho. Tab filho, Enter irmão." : "Arraste para criar um quadro; o que ficar dentro entra nele."}</Hint>
        <button className="chip" onClick={() => showPanel("map")}>Mapa & quadros…</button>
      </>
    );
  }
  if (tool === "ruler") return <RulerOptions mode={mode} />;
  if (tool === "fill" || tool === "gradient") {
    const ic = (d: ReactNode) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{d}</svg>;
    return (
      <>
        {tool === "fill" ? (
          <>
            <Field label="Enxergar" mode={mode}><Seg<"all" | "layer" | "reference"> label="Linhas que o balde enxerga" value={t.fillSource} onChange={(v) => t.set({ fillSource: v })}
              options={[["all", ic(<><rect x="4" y="4" width="10" height="10" rx="1" /><rect x="10" y="10" width="10" height="10" rx="1" /></>), "Todas as camadas visíveis"], ["layer", ic(<rect x="6" y="6" width="12" height="12" rx="1" />), "Só a camada ativa"], ["reference", ic(<><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.5" /></>), "Só as camadas de referência (◎)"]]} /></Field>
            <Field label="Tolerância" mode={mode}><Range label="Tolerância de cor" value={t.fillTolerance} min={0} max={200} step={5} onChange={(v) => t.set({ fillTolerance: v })} fmt={(v) => String(v)} /></Field>
            <Field label="Fechar falhas" mode={mode}><Range label="Fechar falhas nas linhas" value={t.fillGap} min={0} max={12} step={1} onChange={(v) => t.set({ fillGap: v })} fmt={(v) => (v ? `${v}px` : "não")} /></Field>
            <button className={t.fillOpen ? "chip on" : "chip"} aria-pressed={t.fillOpen} onClick={() => t.set({ fillOpen: !t.fillOpen })} title="Preencher mesmo se a área vazar até a borda da tela">Áreas abertas</button>
          </>
        ) : (
          <>
            <Field label="Tipo" mode={mode}><Seg<"linear" | "radial"> label="Tipo de degradê" value={t.gradientKind} onChange={(v) => t.set({ gradientKind: v })}
              options={[["linear", <span key="l" className="grad-sw" style={{ background: `linear-gradient(90deg, ${t.color}, ${t.gradientToClear ? "transparent" : t.color2})` }} />, "Linear"], ["radial", <span key="r" className="grad-sw" style={{ background: `radial-gradient(circle, ${t.color}, ${t.gradientToClear ? "transparent" : t.color2})` }} />, "Radial"]]} /></Field>
            <Field label="Até" mode={mode}><Seg<"c2" | "clear"> label="Cor final" value={t.gradientToClear ? "clear" : "c2"} onChange={(v) => t.set({ gradientToClear: v === "clear" })}
              options={[["c2", <span key="c" className="grad-dot" style={{ background: t.color2 }} />, "Cor secundária (X troca)"], ["clear", <span key="t" className="grad-dot clear" />, "Transparente"]]} /></Field>
          </>
        )}
        <button className={t.fillUnder ? "chip on" : "chip"} aria-pressed={t.fillUnder} onClick={() => t.set({ fillUnder: !t.fillUnder })} title="A tinta entra por baixo dos traços da camada ativa">Por baixo</button>
        <Hint>{tool === "fill" ? "Toque dentro de uma área fechada. A tinta entra na camada ativa como imagem e passa um pouco por baixo das linhas. Use a cor e a opacidade atuais." : "Arraste do começo ao fim do degradê (Shift trava 15°). Ele cobre a folha inteira: numa camada recortada ou com transparência travada fica só dentro do desenho."}</Hint>
      </>
    );
  }
  if (tool === "blur") {
    return (
      <>
        <Field label="Pincel" mode={mode}>
          <select className="ob-select" aria-label="Pincel do desfocar e esfumar" value={t.blurBrush} onChange={(e) => { const u = brushUse(getBrush(e.target.value)); t.set({ blurBrush: e.target.value, ...(u === "blur" || u === "smudge" ? { blurMode: u } : {}) }); }}>
            {listBrushes().map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </Field>
        <Field label="Modo" mode={mode}><Seg label="Modo" value={t.blurMode} onChange={(v) => t.set({ blurMode: v })} options={[["blur", "Desfocar"], ["smudge", "Esfumar"]]} /></Field>
        <Field label="Tamanho" mode={mode}><Range label="Tamanho" value={t.blurSize} min={4} max={300} step={2} onChange={(v) => t.set({ blurSize: v })} fmt={(v) => `${v}px`} /></Field>
        <Field label="Força" mode={mode}><Range label="Força" value={t.blurStrength} min={0.05} max={1} step={0.05} onChange={(v) => t.set({ blurStrength: v })} fmt={(v) => `${Math.round(v * 100)}%`} /></Field>
        <Hint>Passe por cima do desenho: Desfocar suaviza, Esfumar arrasta a cor na direção do traço. Usa a mesma lista de pincéis da caneta e da borracha.</Hint>
      </>
    );
  }
  if (tool === "liquify") {
    return (
      <>
        <Field label="Modo" mode={mode}><Seg<LiquifyMode> label="Modo do liquify" value={t.liquifyMode} onChange={(v) => t.set({ liquifyMode: v })}
          options={LIQUIFY_MODES.map((m) => [m.id, <svg key={m.id} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-label={m.label}>{LIQ_ICON[m.id]}</svg>, m.label])} /></Field>
        <Field label="Tamanho" mode={mode}><Range label="Tamanho do pincel do liquify" value={t.liquifySize} min={20} max={400} step={5} onChange={(v) => t.set({ liquifySize: v })} fmt={(v) => `${v}px`} /></Field>
        <Field label="Força" mode={mode}><Range label="Força do liquify" value={t.liquifyStrength} min={0.05} max={1} step={0.05} onChange={(v) => t.set({ liquifyStrength: v })} fmt={(v) => `${Math.round(v * 100)}%`} /></Field>
        <Hint>Passe por cima dos traços e linhas para deformá-los. Cada passada é um passo de desfazer. Para deformar uma seleção inteira use Objeto → Deformar (Ctrl+Alt+D).</Hint>
      </>
    );
  }
  if (tool === "tape") {
    return (
      <>
        <Field label="Cor" mode={mode}><Swatches label="Cor da fita" value={t.tapeColor} list={["#F2B33D", "#F07A8C", "#6CB6F0", "#7CCB8A", "#B49CF0", "#8A93A6", "#1B2233"]} onPick={(c) => c && t.set({ tapeColor: c })} /></Field>
        <Field label="Padrão" mode={mode}><Seg label="Padrão da fita" value={t.tapePattern} onChange={(v) => t.set({ tapePattern: v })} options={[["stripes", "Listras"], ["solid", "Lisa"], ["dots", "Bolinhas"]]} /></Field>
        <button className="chip" onClick={() => runCommand("tape.revealAll")}>Revelar todas</button>
        <button className="chip" onClick={() => runCommand("tape.hideAll")}>Esconder todas</button>
        <Hint>Arraste por cima do que quer esconder. Com Selecionar, um toque na fita revela/esconde.</Hint>
      </>
    );
  }
  if (tool === "hand") {
    return <Hint>Arraste para mover a tela. Roda do mouse + Ctrl ou pinça para zoom. Espaço segurado faz o mesmo em qualquer ferramenta.</Hint>;
  }
  // selecionar / laço sem seleção
  return (
    <>
      {tool === "lasso"
        ? <Field label="Laço" mode={mode}><Seg label="O que o laço pega" value={t.lassoMode} onChange={(v) => t.set({ lassoMode: v })} options={[["inside", "Só dentro"], ["touch", "Tocando"]]} /></Field>
        : <Field label="Caixa" mode={mode}><Seg label="O que a caixa pega" value={t.boxMode} onChange={(v) => t.set({ boxMode: v })} options={[["auto", "Pela direção", "→ só o que está dentro · ← tudo que a caixa toca"], ["inside", "Só dentro"], ["touch", "Tocando"]]} /></Field>}
      <Field label="Pega" mode={mode}><CatFilter label="O que o laço e a caixa pegam" value={t.selectFilter} onChange={(v) => t.set({ selectFilter: v })} /></Field>
      <button className={t.smartGuides ? "chip on" : "chip"} aria-pressed={t.smartGuides} onClick={() => t.set({ smartGuides: !t.smartGuides })} title={withKey("Guias inteligentes", "view.smartGuides")}>Guias inteligentes</button>
      <button className={t.snapGrid ? "chip on" : "chip"} aria-pressed={t.snapGrid} onClick={() => t.set({ snapGrid: !t.snapGrid })} title={withKey("Encaixar na grade", "view.snapGrid")}>Grade {t.gridSize}</button>
      {mode === "bar" && <Hint>Shift soma à seleção · Shift+arrastar de um vértice cria aresta · Alt+arrastar duplica · duplo clique entra no grupo</Hint>}
    </>
  );
}

const ICONS = {
  alignL: <path d="M5 4v16M8 7h10v4H8zM8 13h6v4H8z" />, alignC: <path d="M12 4v16M6 7h12v4H6zM8 13h8v4H8z" />, alignR: <path d="M19 4v16M6 7h10v4H6zM10 13h6v4h-6z" />,
  alignT: <path d="M4 5h16M7 8h4v10H7zM13 8h4v6h-4z" />, alignM: <path d="M4 12h16M7 6h4v12H7zM13 8h4v8h-4z" />, alignB: <path d="M4 19h16M7 6h4v10H7zM13 10h4v6h-4z" />,
  distH: <path d="M4 4v16M20 4v16M9 8h6v8H9z" />, distV: <path d="M4 4h16M4 20h16M8 9h8v6H8z" />,
};

export const AlignButtons = ({ big = false }: { big?: boolean }) => (
  <div className={big ? "align-grid big" : "row tight"} role="toolbar" aria-label="Alinhar e distribuir">
    {([["align.left", ICONS.alignL, "Alinhar à esquerda"], ["align.hcenter", ICONS.alignC, "Centralizar na horizontal"], ["align.right", ICONS.alignR, "Alinhar à direita"],
      ["align.top", ICONS.alignT, "Alinhar em cima"], ["align.vcenter", ICONS.alignM, "Centralizar na vertical"], ["align.bottom", ICONS.alignB, "Alinhar embaixo"],
      ["dist.h", ICONS.distH, "Distribuir na horizontal"], ["dist.v", ICONS.distV, "Distribuir na vertical"]] as const).map(([id, ic, label]) => (
      <button key={id} className="btn sm" onClick={() => runCommand(id)} aria-label={label} title={withKey(label, id)}><Icon size={18}>{ic}</Icon></button>
    ))}
  </div>
);

/** Opções quando há SELEÇÃO (barra de opções). */
export function SelectionOptions({ mode }: { mode: Mode }) {
  const ids = useSel((s) => s.ids);
  useGroupCtx((s) => s.ctx);
  const page = useDoc((s) => selectActivePage(s));
  const idSet = new Set(ids);
  const els = page.elements.filter((e) => idSet.has(e.id));
  const grp = selectedGroup();
  const g = grp ? groupMap(page).get(grp) : null;
  const allText = els.length > 0 && els.every((e) => e.type === "text");
  const shapes = els.filter((e) => e.type === "rect" || e.type === "ellipse" || e.type === "diamond");
  const lines = els.filter(isLinear);
  const first = els[0];
  const color = first ? (first.type === "stroke" || first.type === "text" || first.type === "frame" ? first.color : first.type === "attachment" ? null : "stroke" in first ? first.stroke : null) : null;
  const opacity = first && "opacity" in first ? first.opacity : 1;

  return (
    <>
      {g && mode === "panel" && (
        <Field label="Grupo" mode={mode}>
          <input className="kb-search" defaultValue={g.name} key={g.id} onBlur={(e) => renameUnit({ kind: "group", id: g.id }, e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} aria-label="Nome do grupo" />
        </Field>
      )}
      {mode === "bar" && <span className="ob-count">{g ? `Grupo “${g.name}”` : `${els.length} ${els.length === 1 ? "objeto" : "objetos"}`}</span>}
      {allText ? (mode === "bar" ? <TextBar /> : <TextPanelBody />) : (
        <>
          {color !== null && <Field label="Cor" mode={mode}><Swatches label="Cor" value={color} onPick={(c) => c && applyColor(c)} more /></Field>}
          {shapes.length > 0 && (
            <>
              <Field label="Preenchimento" mode={mode}><Swatches label="Preenchimento" value={shapes[0].type !== "stroke" && "fill" in shapes[0] ? (shapes[0].fill as string | null) : null} list={FILLS}
                onPick={(c) => patchSelection((e) => (e.type === "rect" || e.type === "ellipse" || e.type === "diamond" ? { ...e, fill: c } : e))} /></Field>
              <Field label="Contorno" mode={mode}><Seg label="Estilo do contorno" value={"strokeStyle" in shapes[0] ? shapes[0].strokeStyle : "solid"} options={lineStyles}
                onChange={(v) => patchSelection((e) => (e.type === "rect" || e.type === "ellipse" || e.type === "diamond" ? { ...e, strokeStyle: v } : e))} /></Field>
            </>
          )}
          {lines.length > 0 && (
            <>
              <Field label="Início" mode={mode}>{headSel(lines[0].startHead, (h) => patchSelection((e) => (isLinear(e) ? { ...e, startHead: h } : e)), "Ponta inicial")}</Field>
              <Field label="Fim" mode={mode}>{headSel(lines[0].endHead, (h) => patchSelection((e) => (isLinear(e) ? { ...e, endHead: h } : e)), "Ponta final")}</Field>
              <Field label="Traço" mode={mode}><Seg label="Estilo da linha" value={lines[0].strokeStyle} options={lineStyles} onChange={(v) => patchSelection((e) => (isLinear(e) ? { ...e, strokeStyle: v } : e))} /></Field>
            </>
          )}
          {mode === "panel" && first && "opacity" in first && (
            <Field label="Opacidade" mode={mode}>
              <Range label="Opacidade" value={opacity} min={0.05} max={1} step={0.05} fmt={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => patchSelection((e) => ("opacity" in e ? ({ ...e, opacity: v } as HirakuElement) : e))} />
            </Field>
          )}
        </>
      )}
      {els.length > 1 && <AlignButtons />}
      {mode === "bar" && (
        <div className="row tight">
          {grp
            ? <button className="chip" onClick={() => runCommand("obj.ungroup")} title={withKey("Desagrupar", "obj.ungroup")}>Desagrupar</button>
            : els.length > 1 && <button className="chip" onClick={() => runCommand("obj.group")} title={withKey("Agrupar", "obj.group")}>Agrupar</button>}
          <button className="chip" onClick={() => runCommand("obj.lock")} title={withKey("Travar", "obj.lock")}>Travar</button>
        </div>
      )}
      {mode === "panel" && first?.type === "attachment" && first.kind === "block" && <button className="chip" onClick={() => runCommand("obj.edit")}>Editar bloco…</button>}
      {mode === "panel" && els.length > 0 && (
        <div className="row">
          <button className="chip" onClick={() => showPanel("transform")}>Transformação…</button>
          <button className="chip" onClick={() => showPanel("align")}>Alinhamento…</button>
          <button className="chip" onClick={() => showPanel("objects")}>Objetos…</button>
        </div>
      )}
    </>
  );
}

/** Barra de opções (embaixo do menu): seleção tem prioridade sobre a ferramenta. */
export function OptionsBar() {
  const hasSel = useSel((s) => s.ids.length > 0);
  const tool = useTool((s) => s.tool);
  const editing = useEdit((s) => !!s.session);
  const name = hasSel && !editing ? "Seleção" : ({ select: "Selecionar", lasso: "Laço", pen: "Caneta", eraser: "Borracha", hand: "Mão", text: "Texto", rect: "Retângulo", ellipse: "Elipse", diamond: "Losango", arrow: "Seta", line: "Linha", mindmap: "Mapa mental", frame: "Quadro", laser: "Laser", laserpen: "Caneta laser", tape: "Fita", ruler: "Réguas", liquify: "Liquify", blur: "Desfocar e esfumar", fill: "Balde", gradient: "Degradê", vertex: "Vértice", edge: "Aresta" } as Record<string, string>)[tool] ?? tool;
  return (
    <div className="optionsbar" role="toolbar" aria-label={`Opções: ${name}`} data-text-ui={editing ? "" : undefined}>
      <button className="ob-name" onClick={() => showPanel("props")} title="Abrir o painel Propriedades">{name}</button>
      <span className="vsep" aria-hidden="true" />
      <div className="ob-body" onWheel={(e) => { const el = e.currentTarget; if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY; }}>{hasSel && !editing ? <SelectionOptions mode="bar" /> : <ToolOptions mode="bar" />}</div>
      <span className="ob-fill" />
      <button className="btn sm" onClick={() => useDoc.getState().undo()} aria-label="Desfazer" title={withKey("Desfazer", "edit.undo")}><Icon size={18}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></Icon></button>
      <button className="btn sm" onClick={() => useDoc.getState().redo()} aria-label="Refazer" title={withKey("Refazer", "edit.redo")}><Icon size={18}><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 000 12h3" /></Icon></button>
      <button className="btn sm" onClick={() => useUI.getState().setLibraryOpen(true)} aria-label="Biblioteca" title={withKey("Biblioteca de blocos", "insert.library")}><Icon size={18}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><path d="M16.5 13v7M13 16.5h7" /></Icon></button>
    </div>
  );
}

const NO_RULERS: never[] = [];
const LIQ_ICON: Record<LiquifyMode, ReactNode> = {
  push: <><path d="M4 12h12" /><path d="M12 7l5 5-5 5" /><circle cx="6" cy="12" r="2.5" opacity=".4" /></>,
  bloat: <><circle cx="12" cy="12" r="3" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4M18 6l-2.5 2.5M6 18l2.5-2.5M6 6l2.5 2.5M18 18l-2.5-2.5" /></>,
  pinch: <><circle cx="12" cy="12" r="2" /><path d="M12 3v5l-2-2M12 8l2-2M12 21v-5l-2 2M12 16l2 2M3 12h5l-2-2M8 12l-2 2M21 12h-5l2-2M16 12l2 2" /></>,
  twirl: <path d="M12 12a2 2 0 102-2 5 5 0 10-5 5 8 8 0 108-8" />,
  untwirl: <path d="M12 12a2 2 0 11-2-2 5 5 0 115 5 8 8 0 11-8-8" />,
  smooth: <path d="M3 15c3-6 5 4 9-2s6 2 9-2" />,
};
// prévias dos modos da borracha: o traço (sólido) e o que some (tracejado)
const ERASER_ICON: Record<string, ReactNode> = {
  stroke: <><path d="M3 14c4-8 8 4 12-4s6 2 8-2" strokeDasharray="2 3" opacity=".5" /><path d="M18 4l4 4" /></>,
  pixel: <><path d="M3 14c3-6 5-2 7-4" /><path d="M10 10c2-2 3 0 5-1" strokeDasharray="2 3" opacity=".5" /><path d="M15 9c3-2 5 1 8-3" /></>,
  brush: <><path d="M3 14c4-8 8 4 12-4s6 2 8-2" /><circle cx="13" cy="10" r="4" fill="currentColor" fillOpacity=".25" stroke="none" /></>,
  soft: <><path d="M3 14c4-8 8 4 12-4s6 2 8-2" /><circle cx="13" cy="10" r="5" fill="currentColor" fillOpacity=".12" stroke="none" /><circle cx="13" cy="10" r="2.5" fill="currentColor" fillOpacity=".2" stroke="none" /></>,
  intersect: <><path d="M2 12h8" /><path d="M10 12h8" strokeDasharray="2 3" opacity=".5" /><path d="M18 12h6M10 3v15M18 3v15" /></>,
};
const RULER_ICON: Record<RulerKind, ReactNode> = {
  line: <><path d="M4 18L20 6" /><circle cx="4" cy="18" r="1.6" /><circle cx="20" cy="6" r="1.6" /></>,
  parallel: <path d="M3 15L15 3M7 19L19 7M11 23L23 11" />,
  radial: <><circle cx="12" cy="12" r="1.5" /><path d="M12 3v5M12 16v5M3 12h5M16 12h5M5.6 5.6l3.2 3.2M15.2 15.2l3.2 3.2M5.6 18.4l3.2-3.2M15.2 8.8l3.2-3.2" /></>,
  concentric: <><circle cx="12" cy="12" r="3" /><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="10" /></>,
  symmetry: <><path d="M12 2v20" strokeDasharray="2 2" /><path d="M9 7C5 8 4 13 8 16M15 7c4 1 5 6 1 9" /></>,
  perspective: <><path d="M2 9h20" /><path d="M5 9l-3 13M5 9l6 13M5 9l15 13M19 9l3 13M19 9l-6 13" opacity=".6" /><circle cx="5" cy="9" r="1.4" /><circle cx="19" cy="9" r="1.4" /></>,
};

/** Réguas (0.22): tipo da próxima, ajustes da régua escolhida e encaixe geral. */
function RulerOptions({ mode }: { mode: Mode }) {
  const t = useTool();
  const rulers = useDoc((s) => selectActivePage(s).rulers ?? NO_RULERS);
  const activeId = useRulerUI((s) => s.active);
  const act = rulers.find((r) => r.id === activeId) ?? null;
  const count = act?.kind === "symmetry" ? act.count ?? 2 : t.rulerCount;
  const mirror = act?.kind === "symmetry" ? act.mirror !== false : t.rulerMirror;
  const points = act?.kind === "perspective" ? act.points ?? 2 : t.rulerPoints;
  const kind = act?.kind ?? t.rulerKind;
  const setCount = (n: number) => { t.set({ rulerCount: n }); if (act?.kind === "symmetry") updateRuler(act.id, { count: n }); };
  const setMirror = (m: boolean) => { t.set({ rulerMirror: m }); if (act?.kind === "symmetry") updateRuler(act.id, { mirror: m }); };
  const setPoints = (p: 1 | 2 | 3) => {
    t.set({ rulerPoints: p });
    if (act?.kind === "perspective") {
      const d = Math.hypot(act.b.x - act.a.x, act.b.y - act.a.y) || 400;
      updateRuler(act.id, { points: p, ...(p === 3 && !act.c ? { c: { x: (act.a.x + act.b.x) / 2, y: (act.a.y + act.b.y) / 2 + d } } : {}) });
    }
  };
  return (
    <>
      <Field label="Nova régua" mode={mode}>
        <Seg<RulerKind> label="Tipo da régua" value={t.rulerKind} onChange={(v) => { t.set({ rulerKind: v }); useRulerUI.getState().set(null); }}
          options={RULER_KINDS.map((k) => [k.id, <svg key={k.id} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-label={k.label}>{RULER_ICON[k.id]}</svg>, `${k.label}: ${k.hint}`])} />
      </Field>
      {kind === "symmetry" && (
        <>
          <Field label="Linhas" mode={mode}><Range label="Número de linhas da simetria" value={count} min={2} max={12} step={1} onChange={setCount} fmt={(v) => String(v)} /></Field>
          {count > 2 && <button className={mirror ? "chip on" : "chip"} aria-pressed={mirror} onClick={() => setMirror(!mirror)} title="Também espelha cada fatia (caleidoscópio)">Espelhar</button>}
        </>
      )}
      {kind === "perspective" && (
        <Field label="Pontos" mode={mode}><Seg<"1" | "2" | "3"> label="Pontos de fuga" value={String(points) as "1" | "2" | "3"} onChange={(v) => setPoints(+v as 1 | 2 | 3)} options={[["1", "1", "1 ponto de fuga"], ["2", "2", "2 pontos de fuga"], ["3", "3", "3 pontos de fuga"]]} /></Field>
      )}
      {act && (
        <>
          <button className={act.snap !== false ? "chip on" : "chip"} aria-pressed={act.snap !== false} onClick={() => updateRuler(act.id, { snap: act.snap === false })} title="O traço gruda nesta régua">Encaixar nesta</button>
          <button className="chip" onClick={() => updateRuler(act.id, { visible: act.visible === false })} title="Esconder a régua (escondida não guia)">{act.visible === false ? "Mostrar" : "Esconder"}</button>
          <button className="chip" onClick={() => removeRuler(act.id)}>Apagar régua</button>
        </>
      )}
      <button className={t.rulersSnap ? "chip on" : "chip"} aria-pressed={t.rulersSnap} onClick={() => runCommand("ruler.snap")} title={withKey("Encaixar nas réguas", "ruler.snap")}>Réguas ligadas</button>
      {rulers.length > 0 && <button className="chip" onClick={() => clearRulers()}>Apagar todas ({rulers.length})</button>}
      <Hint>Arraste para criar (Shift trava 15°). Arraste as bolinhas para ajustar e a linha para mover. Com a caneta, o traço segue a régua.</Hint>
    </>
  );
}
