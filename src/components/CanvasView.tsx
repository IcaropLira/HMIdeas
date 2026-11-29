import type { CSSProperties } from "react";
import { useTheme } from "../core/theme";
import { useEffect, useRef, useState } from "react";
import { applyColor, elementColor } from "../core/actions";
import { brushDyn, brushStab, getBrush } from "../core/brushes";
import { DEFAULT_TIP } from "../core/engine";
import { StabilizerState, makeStabilizer } from "../core/engine";
import { tipOutline } from "../render/tipCursor";
import { panBy, screenToWorld, zoomAt } from "../core/camera";
import { elementHit } from "../core/geometry";
import { bindableAt, clearBindingsTo, makeBinding, solveArrow } from "../core/binding";
import { eraseStep, eraseToIntersection } from "../core/erase";
import { isScribble, passes, scribbleTargets } from "../core/handwriting";
import { blockAt } from "../core/blockElement";
import { recognize } from "../core/recognize";
import { makeLinear, snapAngle } from "../core/linear";
import { ArrowBinding, ArrowHead, HirakuDoc, HirakuElement, InkPoint, LinearElement, LinearType, NodeElement, SHAPE_TYPES, ShapeElement, ShapeType, StrokeElement, TextElement, newId } from "../core/model";
import { Box, Pt, boxFromDrag, makeShape, outlinePath } from "../core/shapes";
import { EraserMode, activeEngineCfg, selectActivePage, useDoc, useSel, useTool, useView } from "../core/store";
import { beginEditText, beginNewText, commitText, useEdit } from "../core/textEdit";
import { InputController, Sample } from "../input/InputController";
import { Renderer } from "../render/Renderer";
import { InkStyle } from "../render/strokeDraw";
import { addChildTo, createFrameFromBox, createRootAt } from "../core/mapActions";
import { createSelectController } from "../tools/selectTool";
import { useUI } from "../core/ui";
import { importData, worldPoint as dropPoint } from "./clipboard";
import { detectWebGL, useGfx } from "../core/webgl";
import { EmbedLayer } from "./EmbedLayer";
import { clampScroll, scrollLayout } from "../core/embed";
import { useEmbedView } from "../core/embedView";
import { useAlgo } from "../core/algoView";
import { activeLayerId, interactiveElements, isEraseStroke, layerIdOf } from "../core/layers";
import { hiddenIds } from "../core/groups";
import { effectiveLayers } from "../core/layerFolders";
import { loadFonts } from "../core/text";
import { useGroupCtx } from "../core/groupActions";
import { wheelFlip } from "../core/pageView";
import { StrokeGuide, beginGuide, makeRuler, rulerHandleAt, Ruler } from "../core/rulers";
import { endRulerPreview, pageRulers, previewRulers, useRulerUI } from "./rulerActions";
import { moveHandle, useWarp, warpLines } from "./warpActions";
import { liquifyElement } from "../core/warp";
import { bucketAt, gradientFromTo } from "./fillTool";
import { makeEdge, makeVertex, nextVertexName, useEdgeLabel, useGraphTool, vertexAt } from "../core/graphEdit";

interface Smoothed { x: number; y: number; p: number; t: number }
type Mode = "ink" | "erase" | "shape" | "linear" | "select" | "text" | "frame" | "tape" | "laser" | "laserpen" | "graph" | "ruler" | "warp" | "liquify" | "gradient";

const isShapeTool = (t: string): t is ShapeType => (SHAPE_TYPES as string[]).includes(t);
const isLinearTool = (t: string): t is LinearType => t === "line" || t === "arrow";

/** Traço reconhecido como forma perfeita (linha, retângulo, elipse, losango, polígono) com a cor/espessura da caneta. */
function recognizedElements(points: InkPoint[], style: { color: string; width: number }): HirakuElement[] | null {
  const r = recognize(points);
  if (!r) return null;
  const sw = Math.max(1.5, style.width);
  if (r.kind === "line" || r.kind === "polygon") {
    const pts = r.kind === "line" ? [r.a, r.b] : [...r.points, r.points[0]];
    return [{ id: newId(), type: "line", points: pts.map((p) => ({ x: p.x, y: p.y })), stroke: style.color, strokeWidth: sw, strokeStyle: "solid", startHead: "none", endHead: "none", curved: false, opacity: 1 }];
  }
  return [makeShape(newId(), r.kind, { x: r.x, y: r.y, w: r.w, h: r.h }, { stroke: style.color, strokeWidth: sw, strokeStyle: "solid", fill: null, rounded: false })];
}

export function CanvasView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tool = useTool((s) => s.tool);
  const picking = useTool((s) => s.picking);
  const hostStyle = useViewTransform();

  useEffect(() => {
    const host = hostRef.current!;
    const canvas = canvasRef.current!;
    const renderer = new Renderer();

    // Colar (Ctrl+V) é tratado globalmente em components/clipboard.ts; aqui só arrastar-e-soltar.
    const onDragOver = (ev: DragEvent) => { ev.preventDefault(); if (ev.dataTransfer) ev.dataTransfer.dropEffect = "copy"; };
    const onDrop = (ev: DragEvent) => {
      ev.preventDefault();
      if (ev.dataTransfer) void importData(ev.dataTransfer, dropPoint(ev.clientX, ev.clientY));
    };
    // Roda do mouse sobre um PDF selecionado em modo rolagem rola o documento (e não move a tela).
    // Pinça/Ctrl+roda continuam dando zoom no canvas.
    const onWheel = (ev: WheelEvent) => {
      if (ev.ctrlKey || ev.metaKey) return;
      // caderno com páginas: rolar além do fim da folha vira a página
      if (!ev.shiftKey && wheelFlip(ev.deltaMode === 1 ? ev.deltaY * 32 : ev.deltaY)) { ev.preventDefault(); ev.stopPropagation(); return; }
      const ids = useSel.getState().ids;
      if (ids.length !== 1) return;
      const el = selectActivePage(useDoc.getState()).elements.find((x) => x.id === ids[0]);
      if (!el || el.type !== "attachment" || el.kind !== "pdf" || el.mode !== "scroll") return;
      const cam = useView.getState().camera;
      const P = screenToWorld(cam, ev.clientX, ev.clientY);
      if (P.x < el.x || P.x > el.x + el.w || P.y < el.y || P.y > el.y + el.h) return;
      ev.preventDefault();
      ev.stopPropagation();
      const L = scrollLayout(el.w, el.ratio ?? 1.414, Math.max(1, el.pages ?? 1));
      const dy = (ev.deltaMode === 1 ? ev.deltaY * 32 : ev.deltaY) / cam.zoom;
      const v = useEmbedView.getState();
      v.setScroll(el.id, clampScroll((v.scroll[el.id] ?? 0) + dy, L.total, el.h));
    };
    host.addEventListener("wheel", onWheel, { capture: true, passive: false });
    host.addEventListener("dragover", onDragOver as EventListener);
    host.addEventListener("drop", onDrop as EventListener);
    const selectCtl = createSelectController(renderer);
    const unsubs: Array<() => void> = [];
    let input: InputController | null = null;
    let disposed = false;

    // --- estado do gesto atual ---
    let mode: Mode = "ink";
    let points: InkPoint[] = [];
    let stab: StabilizerState | null = null; // estabilizador do motor (em px de tela)
    let engineCfg = activeEngineCfg();
    let smP = 0.5; // pressão levemente suavizada
    let tilt: { tx: number; ty: number } | null = null; // inclinação atual da caneta (só se o pincel usa o sensor)
    let wantTilt = false;
    // pincel que mistura com o papel (0.30): lê a cor embaixo de cada ponto novo; `pickSeq` descarta leituras de traços já gravados
    let wantPick = false;
    let pickSeq = 0;
    let pickLast = { x: 0, y: 0 };
    const pickFor = (pt: InkPoint, sx: number, sy: number, dx = 0, dy = 0, r = 0) => {
      if (!wantPick) return;
      const seq = pickSeq;
      // lê um pouco À FRENTE do traço (onde a tinta dele ainda não chegou)
      const l = Math.hypot(dx, dy);
      const ax = l > 0.01 ? sx + (dx / l) * (r + 2) : sx, ay = l > 0.01 ? sy + (dy / l) * (r + 2) : sy;
      renderer.samplePaper(ax, ay, (c) => { if (seq === pickSeq) pt.c = c; });
    };
    let raw: Smoothed = { x: 0, y: 0, p: 0.5, t: 0 }; // última amostra real (tela)
    let style = {
      color: "#000", width: 2, sens: 1, smoothing: 0, taper: 0, brush: "pen", opacity: 1,
      lineStyle: "solid" as ShapeElement["strokeStyle"], fill: null as string | null, rounded: true,
      startHead: "none" as ArrowHead, endHead: "arrow" as ArrowHead, curved: false,
    };
    let erased = new Set<string>();
    /** Traços já cortados neste gesto de "apagar até a interseção" (cada um uma vez por passada). */
    let cutDone = new Set<string>();
    let lastErase: Pt | null = null;
    // borracha de pixel: documento de antes do gesto (um único passo de desfazer) e lista em andamento
    let eraseMode: EraserMode = "stroke";
    /** Traço ao vivo é uma borracha de pincel (0.20): apaga dentro da camada ativa. */
    let eraserInk = false;
    /** Traço da ferramenta Desfocar/Esfumar (não pinta tinta; ver render/effectFilter.ts). */
    let effectInk = false;
    let eraseBase: HirakuDoc | null = null;
    let eraseEls: HirakuElement[] | null = null;
    let shapeType: ShapeType = "rect";
    let shapeStart: Pt = { x: 0, y: 0 };
    let shapeBox: Box | null = null;
    // apagados "de fora" (isolamento, reprodução do áudio): voltam depois de um gesto da borracha
    let extGhosts: Set<string> = new Set();
    // segurar no fim do traço = forma perfeita
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let holdAt: { x: number; y: number } | null = null;
    let holdShape: HirakuElement[] | null = null;
    const clearHold = () => { clearTimeout(holdTimer); holdTimer = undefined; if (holdShape) { holdShape = null; renderer.previewElement(null); } };
    const armHold = (sx: number, sy: number) => {
      if (!useTool.getState().holdShape) return;
      if (holdAt && Math.hypot(sx - holdAt.x, sy - holdAt.y) < 5) return; // parado: o relógio continua
      if (holdShape && holdAt && Math.hypot(sx - holdAt.x, sy - holdAt.y) < 12) return; // tremor depois de virar forma
      clearHold();
      holdAt = { x: sx, y: sy };
      holdTimer = setTimeout(() => {
        if (mode !== "ink" || points.length < 6) return;
        const shaped = recognizedElements(points, style);
        if (!shaped) return;
        holdShape = shaped;
        renderer.previewElement(shaped[0] as ShapeElement | LinearElement);
        navigator.vibrate?.(12);
      }, 600);
    };
    let linType: LinearType = "arrow";
    let linStart: Pt = { x: 0, y: 0 };
    let linEl: LinearElement | null = null;
    // réguas (0.22): criar arrastando, mover a régua ou uma alça; o traço da caneta passa pelo guia
    let rulerBase: HirakuDoc | null = null;
    let rulerDrag: { kind: "new"; start: Pt; id: string; moved: boolean } | { kind: "handle"; id: string; h: "a" | "b" | "c" } | { kind: "move"; id: string; grab: Pt; orig: Ruler } | null = null;
    let guide: StrokeGuide | null = null;
    // deformar (alça arrastada) e liquify (documento de antes + último ponto)
    let warpIdx = -1;
    let liqBase: HirakuDoc | null = null;
    let liqLast: Pt | null = null;
    let gradA: Pt | null = null, gradB: Pt | null = null;
    // ferramentas de grafo: arraste a partir de um vértice
    let graphFrom: NodeElement | null = null;
    let graphStart = { x: 0, y: 0 };
    let graphMoved = false;
    let graphEnd: Pt = { x: 0, y: 0 };
    // setas: elementos da página no início do gesto, ligações das duas pontas e comprimento arrastado
    let linEls: HirakuElement[] = [];
    let linById = new Map<string, HirakuElement>();
    let linStartBind: ArrowBinding | null = null;
    let linEndBind: ArrowBinding | null = null;
    let linDragLen = 0;
    const bindTol = () => 8 / useView.getState().camera.zoom;
    const bindHintUI = (hint: Pt[] | null) =>
      renderer.setSelectionUI({ frame: null, outlines: [], marquee: null, lineEdit: null, bindHint: hint });

    const rulersOf = (d: HirakuDoc): Ruler[] => d.pages.find((p) => p.id === useDoc.getState().activePageId)?.rulers ?? [];
    const newRuler = (id: string, a: Pt, b: Pt): Ruler => {
      const t = useTool.getState();
      return makeRuler(id, t.rulerKind, a, b, { points: t.rulerPoints, count: t.rulerCount, mirror: t.rulerMirror });
    };
    const segDist = (p: Pt, a: Pt, b: Pt) => {
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      if (!l2) return Math.hypot(p.x - a.x, p.y - a.y);
      const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
      return Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u);
    };

    /** Ponto preso à régua (sem régua = o mesmo ponto). */
    const guided = (pt: InkPoint): InkPoint => (guide ? guide.apply(pt) : pt);

    const worldPoint = (x: number, y: number, p: number): InkPoint => {
      const w = screenToWorld(useView.getState().camera, x, y);
      return tilt && wantTilt && (tilt.tx || tilt.ty) ? { x: w.x, y: w.y, p, tx: tilt.tx, ty: tilt.ty } : { x: w.x, y: w.y, p };
    };

    /**
     * Estabilização com filtro One Euro: segura o tremido da mão devagar e quase não atrasa quando a mão
     * corre (sem a ponta "puxada por uma linha" atrás do cursor). Nível 0 = a ponta cola no cursor.
     */
    const startFilters = (s: Sample) => {
      const t = useTool.getState();
      const b = getBrush(eraserInk && t.eraserMode === "brush" ? t.eraserBrush : effectInk ? t.blurBrush : style.brush);
      engineCfg = activeEngineCfg();
      // 0.30: o pincel pode ter o próprio estabilizador (estúdio do pincel); a barra de suavização ainda soma
      const own = brushStab(b);
      const level = own ? own.level + (style.smoothing / 0.9) * 0.3 : (style.smoothing / 0.9) * 0.8 + b.streamline * 0.4 + engineCfg.stabBoost;
      stab = makeStabilizer(own?.mode ?? engineCfg.stabilizer, own ? Math.min(1, level) : level);
      wantTilt = Object.values(b.dynamics ?? {}).some((d) => typeof d === "object" && d && (d.sensor === "tilt" || d.sensor === "tiltDir"));
      wantPick = !eraserInk && !effectInk && (b.tip?.mixCanvas?.amount ?? 0) > 0;
      pickSeq++;
      tilt = s.pointerType === "pen" ? { tx: s.tiltX, ty: s.tiltY } : null;
      stab.push({ x: s.x, y: s.y, p: s.pressure, t: s.time });
      smP = s.pressure;
    };
    /** Amostra crua → pontos do mundo (o estabilizador pode segurar, soltar um ou vários). */
    const smoothStep = (t: Smoothed): InkPoint[] => {
      const out = stab ? stab.push({ x: t.x, y: t.y, p: t.p, t: t.t }) : [{ x: t.x, y: t.y, p: t.p, t: t.t }];
      return out.map((q) => {
        smP += (q.p - smP) * 0.6;
        return guided(worldPoint(q.x, q.y, smP));
      });
    };

    /** Só aceita o ponto se andou ao menos ~0.3px de tela (evita milhares de pontos idênticos). */
    const accept = (pt: InkPoint): boolean => {
      const last = points[points.length - 1];
      if (!last) return true;
      // Amostrar em pixels de tela (não em unidades do documento): mantém a fidelidade
      // ao dar zoom sem criar milhares de pontos quase idênticos durante círculos rápidos.
      const min = 0.6 / useView.getState().camera.zoom;
      return Math.hypot(pt.x - last.x, pt.y - last.y) >= min;
    };

    /** Estilo da tinta: a largura guardada no traço já inclui o multiplicador do brush; opacidade = brush × usuário. */
    const inkStyle = (): InkStyle => {
      if (eraserInk) return eraserStyle();
      if (effectInk) return effectStyle();
      const b = getBrush(style.brush);
      return {
        color: style.color, width: style.width * b.size, sens: style.sens,
        taper: b.taper ?? style.taper, // já resolvido: o traço guarda o afilamento efetivo
        brush: b.id, opacity: b.opacity * style.opacity, dyn: brushDyn(b, activeEngineCfg()),
      };
    };

    /** Borracha de pincel: o traço apaga (blend "erase") com a ponta do pincel escolhido, ou uma goma macia. */
    /** Cursor com o contorno real da ponta do pincel (0.30). */
    const tipCursor = (x: number, y: number, brushId: string, radius: number, color: string, forceDab: boolean) => {
      const b = getBrush(brushId);
      const cfg = activeEngineCfg();
      const dyn = brushDyn(b, forceDab ? { ...cfg, render: "dab" } : cfg);
      renderer.drawBrushCursor(x, y, radius, color, dyn.render === "dab" ? tipOutline(dyn.tip) : null, forceDab);
    };
    /** Borracha de pincel: a ponta do pincel; os outros modos (traço inteiro, macia…), o anel. */
    const eraserCursor = (x: number, y: number) => {
      const t = useTool.getState();
      if (t.eraserMode === "brush") tipCursor(x, y, t.eraserBrush, t.eraserSize / 2, "#FFFFFF", true);
      else renderer.drawEraserCursor(x, y, t.eraserSize / 2);
    };

    const eraserStyle = (): InkStyle => {
      const t = useTool.getState();
      const z = useView.getState().camera.zoom;
      const cfg = activeEngineCfg();
      const soft = eraseMode === "soft";
      const b = getBrush(soft ? "airbrush" : t.eraserBrush);
      const base = brushDyn(b, { ...cfg, render: "dab" });
      const dyn = soft
        ? { ...base, thinning: t.eraserPressure ? 0.4 : 0, minSize: 0.6, render: "dab" as const, tip: { ...base.tip!, hardness: 0, flow: 0.3, spacing: 0.06, image: undefined, shape: undefined }, pressureOpacity: t.eraserPressure ? 0.5 : 0, texture: undefined, dynamics: undefined, erase: true }
        : { ...base, thinning: t.eraserPressure ? Math.max(base.thinning, 0.5) : 0, erase: true, dynamics: t.eraserPressure || base.dynamics?.size?.sensor !== "pressure" ? base.dynamics : { ...base.dynamics, size: undefined } };
      return { color: "#000000", width: t.eraserSize / z, sens: t.eraserPressure ? 0.6 : 0, taper: 0, brush: b.id, opacity: Math.max(0.05, t.eraserStrength), dyn };
    };

    /** Desfocar/Esfumar: carimbos do pincel escolhido (mesma lista da caneta), tamanho em px de tela, força = opacidade. */
    const effectStyle = (): InkStyle => {
      const t = useTool.getState();
      const z = useView.getState().camera.zoom;
      const b = getBrush(t.blurBrush);
      const base = brushDyn(b, { ...activeEngineCfg(), render: "dab" });
      const dyn = { ...base, render: "dab" as const, tip: base.tip ?? { ...DEFAULT_TIP }, texture: undefined, blend: "normal" as const, effect: t.blurMode };
      return { color: "#FFFFFF", width: t.blurSize / z, sens: 0.6, taper: 0, brush: b.id, opacity: Math.max(0.05, t.blurStrength), dyn };
    };

    /** Conta-gotas: pega a cor do elemento mais acima sob o toque (ou a do papel, se não houver nenhum). */
    const pickColorAt = (s: Sample) => {
      const cam = useView.getState().camera;
      const P = screenToWorld(cam, s.x, s.y);
      const page = selectActivePage(useDoc.getState());
      let color = page.background;
      for (let i = page.elements.length - 1; i >= 0; i--) {
        if (elementHit(page.elements[i], P.x, P.y, 3 / cam.zoom)) {
          color = elementColor(page.elements[i]);
          break;
        }
      }
      useTool.getState().set({ picking: false });
      applyColor(color);
    };

    const shapeFrom = (id: string, box: Box): ShapeElement =>
      makeShape(id, shapeType, box, {
        stroke: style.color,
        strokeWidth: style.width,
        strokeStyle: style.lineStyle,
        fill: style.fill,
        rounded: style.rounded,
      });

    /** Raio da borracha em px de tela; com caneta e "pressão" ligada, a pressão muda o tamanho (0.4× a 1.6×). */
    const eraserRadiusPx = (s: Sample) => {
      const t = useTool.getState();
      const k = t.eraserPressure && s.pointerType === "pen" ? 0.4 + 1.2 * s.pressure : 1;
      return (t.eraserSize / 2) * k;
    };

    const eraseTo = (s: Sample) => {
      const cam = useView.getState().camera;
      const radiusPx = eraserRadiusPx(s);
      const r = radiusPx / cam.zoom;
      const to = screenToWorld(cam, s.x, s.y);
      const from = lastErase ?? to;
      // Interpola entre amostras: arrastar rápido não "pula" elementos.
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (r * 0.5)));
      if (eraseMode === "intersect") {
        // apagar até a interseção: cada traço tocado perde o trecho entre os cruzamentos mais próximos
        const pg = selectActivePage(useDoc.getState());
        let els = eraseEls ?? pg.elements;
        const blocked = new Set(pg.layers.filter((l) => !l.visible || l.locked).map((l) => l.id));
        const strokes = els.filter((e): e is StrokeElement => e.type === "stroke" && !e.dyn?.erase && !e.dyn?.effect && !blocked.has(layerIdOf(pg, e)));
        let changed = false;
        for (let i = 1; i <= steps; i++) {
          const x = from.x + ((to.x - from.x) * i) / steps, y = from.y + ((to.y - from.y) * i) / steps;
          for (const st of strokes) {
            if (cutDone.has(st.id)) continue;
            const res = eraseToIntersection(st, x, y, r, strokes);
            if (!res) continue;
            cutDone.add(st.id);
            for (const p of res) cutDone.add(p.id);
            const idx = els.findIndex((e) => e.id === st.id);
            if (idx >= 0) { els = [...els.slice(0, idx), ...res, ...els.slice(idx + 1)]; changed = true; }
          }
        }
        if (changed) { eraseEls = els; useDoc.getState().previewElements(els); }
      } else if (eraseMode === "pixel") {
        const pg = selectActivePage(useDoc.getState());
        const base = eraseEls ?? pg.elements;
        // camadas ocultas/travadas ficam intactas (os pedaços de um traço cortado herdam a camada do original)
        const blocked = new Set(pg.layers.filter((l) => !l.visible || l.locked).map((l) => l.id));
        const ef = useTool.getState().eraserFilter;
        const keep = (e: HirakuElement) => isEraseStroke(e) || blocked.has(layerIdOf(pg, e)) || (ef.length > 0 && !passes(e, ef));
        let els = base;
        const gone = new Set<string>();
        for (let i = 1; i <= steps; i++) {
          const res = eraseStep(els, from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps, r, keep);
          els = res.elements;
          res.removedIds.forEach((id) => gone.add(id));
        }
        if (els !== base) {
          // Setas ligadas a uma forma apagada soltam a ponta, como na borracha de traço.
          eraseEls = gone.size ? clearBindingsTo(els, gone) : els;
          useDoc.getState().previewElements(eraseEls);
        }
      } else {
        const ef = useTool.getState().eraserFilter;
        const elements = interactiveElements(selectActivePage(useDoc.getState())).filter((e) => passes(e, ef));
        for (let i = 1; i <= steps; i++) {
          const x = from.x + ((to.x - from.x) * i) / steps;
          const y = from.y + ((to.y - from.y) * i) / steps;
          for (const el of elements) {
            if (el.type === "node" || el.type === "frame") continue; // estrutura: só Delete apaga
            if (!erased.has(el.id) && elementHit(el, x, y, r)) erased.add(el.id);
          }
        }
        renderer.setGhosts(extGhosts.size ? new Set([...extGhosts, ...erased]) : erased);
      }
      lastErase = to;
      renderer.drawEraserCursor(s.x, s.y, radiusPx);
    };

    const syncRulers = () => {
      const page = selectActivePage(useDoc.getState());
      const t = useTool.getState();
      renderer.setRulers(page.rulers, t.tool === "ruler" ? useRulerUI.getState().active : null, t.rulersSnap, t.tool === "ruler");
    };

    const syncDoc = () => {
      const page = selectActivePage(useDoc.getState());
      renderer.setPaper(page.paper, page.background, page.paperScale ?? 1, page.lineColor ?? null);
      renderer.setTransparent(!!page.transparent && !!page.size);
      renderer.setSheet(page.size ?? null);
      renderer.syncPage(page.elements, effectiveLayers(page), hiddenIds(page));
      syncRulers();
      // Poda ids de elementos que não existem mais (apagados, desfeitos…).
      const alive = new Set(page.elements.map((e) => e.id));
      const ids = useSel.getState().ids;
      const kept = ids.filter((id) => alive.has(id));
      if (kept.length !== ids.length) useSel.getState().set(kept);
      selectCtl.refresh();
    };

    (async () => {
      // Sem WebGL o Pixi não desenha nada: avisa em vez de deixar o quadro em branco (components/WebGLNotice).
      if (!detectWebGL()) {
        useGfx.setState({ problem: "no-webgl" });
        return;
      }
      try {
        await renderer.init(canvas, host);
        void loadFonts().then(() => renderer.repaintText());
      } catch (e) {
        console.error("Falha ao iniciar o renderer", e);
        useGfx.setState({ problem: "init-failed" });
        try { renderer.destroy(); } catch { /* já estava quebrado */ }
        return;
      }
      if (disposed) {
        renderer.destroy();
        return;
      }

      renderer.setCamera(useView.getState().camera);
      const look = () => { const th = useTheme.getState(); renderer.setLook({ sel: th.selColor, guide: th.guideColor, desk: th.desk }); };
      look();
      syncDoc();

      unsubs.push(
        useDoc.subscribe((s, prev) => {
          if (s.doc !== prev.doc || s.activePageId !== prev.activePageId) syncDoc();
        }),
        useView.subscribe((s) => renderer.setCamera(s.camera)),
        // Virar página / rolar um PDF: repinta só os PDFs que mudaram.
        useEmbedView.subscribe((s, prev) => {
          if (s.page === prev.page && s.scroll === prev.scroll) return;
          for (const id of new Set([...Object.keys(s.page), ...Object.keys(s.scroll)])) {
            if (s.page[id] !== prev.page[id] || s.scroll[id] !== prev.scroll[id]) renderer.refreshAttachment(id);
          }
        }),
        useSel.subscribe(() => selectCtl.refresh()),
        (() => { const g = (e: Event) => { extGhosts = (e as CustomEvent<Set<string>>).detail; renderer.setGhosts(extGhosts); }; window.addEventListener("hm-ghosts", g); return () => window.removeEventListener("hm-ghosts", g); })(),
        useTheme.subscribe((s, prev) => { if (s.selColor !== prev.selColor || s.guideColor !== prev.guideColor || s.desk !== prev.desk) { look(); selectCtl.refresh(); } }),
        useGroupCtx.subscribe(() => selectCtl.refresh()),
        (() => { const t = useTool.getState(); renderer.laserConfig({ color: t.laserColor, trail: t.laserTrail, hold: t.laserHold }); return () => undefined; })(),
        useAlgo.subscribe((s, prev) => { if (s.overlay !== prev.overlay) renderer.setAlgoOverlay(s.overlay); }),
        // O texto em edição some do canvas (a <textarea> o substitui).
        useEdit.subscribe((s) => renderer.setHidden(s.session?.id ?? null)),
        useRulerUI.subscribe(() => syncRulers()),
        useWarp.subscribe((w) => renderer.setWarpOverlay(w.active ? { lines: warpLines(), handles: w.handles } : null)),
        useTool.subscribe((s, prev) => {
          if (s.rulersSnap !== prev.rulersSnap || s.tool !== prev.tool) syncRulers();
          if (s.laserColor !== prev.laserColor || s.laserTrail !== prev.laserTrail || s.laserHold !== prev.laserHold) renderer.laserConfig({ color: s.laserColor, trail: s.laserTrail, hold: s.laserHold });
          if (s.tool === prev.tool) return;
          if (s.tool !== "laser") renderer.laserHide();
          commitText();
          if (s.tool !== "eraser" && s.tool !== "liquify") renderer.hideEraserCursor();
          // Trocar para uma ferramenta de desenho desfaz a seleção.
          if (s.tool !== "select" && s.tool !== "lasso") useSel.getState().clear();
        }),
      );

      input = new InputController(
        canvas,
        {
          drawStart(s) {
            const t = useTool.getState();
            // O círculo do pincel ficava parado onde a caneta encostou (parecia uma "bolinha" no começo do traço):
            // some enquanto desenha e volta no próximo movimento sem encostar.
            if (t.tool !== "eraser" && t.tool !== "blur" && !s.eraserTip) renderer.hideEraserCursor();
            style = {
              color: t.color, width: t.width, sens: t.pressureSens, smoothing: t.smoothing, taper: t.taper,
              brush: t.brush, opacity: t.opacity,
              lineStyle: t.lineStyle, fill: t.fill, rounded: t.rounded,
              startHead: t.startHead, endHead: t.endHead, curved: t.curved,
            };

            if (useWarp.getState().active) {
              // deformar: só as alças respondem (aplicar/cancelar na barra ou Enter/Esc)
              const cam = useView.getState().camera;
              const P = screenToWorld(cam, s.x, s.y);
              const tol = (s.pointerType === "mouse" ? 9 : 18) / cam.zoom;
              const hs = useWarp.getState().handles;
              let best = -1, bd = tol;
              hs.forEach((h, i) => { const d = Math.hypot(h.x - P.x, h.y - P.y); if (d <= bd) { bd = d; best = i; } });
              warpIdx = best;
              mode = best >= 0 ? "warp" : "text";
              return;
            }
            if (t.tool === "fill" && !s.eraserTip) {
              const P = screenToWorld(useView.getState().camera, s.x, s.y);
              mode = "text";
              void bucketAt(P.x, P.y);
              return;
            }
            if (t.tool === "gradient" && !s.eraserTip) {
              mode = "gradient";
              gradA = gradB = screenToWorld(useView.getState().camera, s.x, s.y);
              return;
            }
            if (t.tool === "liquify" && !s.eraserTip) {
              mode = "liquify";
              liqBase = useDoc.getState().doc;
              liqLast = screenToWorld(useView.getState().camera, s.x, s.y);
              renderer.drawEraserCursor(s.x, s.y, t.liquifySize / 2);
              return;
            }
            if (t.picking) {
              mode = "text"; // sem movimento/fim: só pega a cor e acabou
              pickColorAt(s);
            } else if ((s.eraserTip || t.tool === "eraser") && t.eraserMode !== "brush" && t.eraserMode !== "soft") {
              mode = "erase";
              erased = new Set();
              cutDone = new Set();
              lastErase = null;
              eraseMode = t.eraserMode;
              eraseBase = useDoc.getState().doc;
              eraseEls = null;
              eraseTo(s);
            } else if (t.tool === "text") {
              // Clique num texto edita; clique no vazio cria um novo.
              mode = "text";
              const cam = useView.getState().camera;
              const P = screenToWorld(cam, s.x, s.y);
              const els = interactiveElements(selectActivePage(useDoc.getState()));
              let hit: TextElement | null = null;
              for (let i = els.length - 1; i >= 0 && !hit; i--) {
                const e = els[i];
                if (e.type === "text" && elementHit(e, P.x, P.y, 4 / cam.zoom)) hit = e;
              }
              if (hit) beginEditText(hit);
              else beginNewText(P);
            } else if (t.tool === "mindmap") {
              // clique num nó = novo filho; clique no vazio = novo mapa
              mode = "text";
              const cam = useView.getState().camera;
              const P = screenToWorld(cam, s.x, s.y);
              const els = interactiveElements(selectActivePage(useDoc.getState()));
              let hit: string | null = null;
              for (let i = els.length - 1; i >= 0 && !hit; i--) {
                const e = els[i];
                if (e.type === "node" && !e.hidden && elementHit(e, P.x, P.y, 4 / cam.zoom)) hit = e.id;
              }
              if (hit) addChildTo(hit);
              else createRootAt(P);
            } else if (t.tool === "vertex" || t.tool === "edge") {
              // Vértice: toque no vazio cria; arrastar de um vértice liga. Aresta: arrastar de um vértice a outro (ou ao vazio).
              mode = "graph";
              const cam = useView.getState().camera;
              const P = screenToWorld(cam, s.x, s.y);
              const els = interactiveElements(selectActivePage(useDoc.getState()));
              graphFrom = vertexAt(els, P, (s.pointerType === "mouse" ? 4 : 10) / cam.zoom);
              graphStart = { x: s.x, y: s.y };
              graphMoved = false;
              graphEnd = P;
              if (!graphFrom) {
                mode = "text"; // nada a arrastar
                if (t.tool === "vertex") {
                  const v = makeVertex(nextVertexName(selectActivePage(useDoc.getState()).elements), P);
                  useDoc.getState().addElement(v);
                  useSel.getState().set([v.id]);
                } else {
                  useUI.getState().showToast("Arraste de um vértice até outro para ligar (soltar no vazio cria um vértice novo).");
                }
              }
            } else if (t.tool === "ruler") {
              mode = "ruler";
              const cam = useView.getState().camera;
              const P = screenToWorld(cam, s.x, s.y);
              const tol = (s.pointerType === "mouse" ? 8 : 16) / cam.zoom;
              const rs = pageRulers();
              rulerBase = useDoc.getState().doc;
              rulerDrag = null;
              for (let i = rs.length - 1; i >= 0 && !rulerDrag; i--) {
                const h = rulerHandleAt(rs[i], P, tol);
                if (h) rulerDrag = { kind: "handle", id: rs[i].id, h };
              }
              for (let i = rs.length - 1; i >= 0 && !rulerDrag; i--) {
                const r = rs[i];
                const seg = r.kind === "line" || r.kind === "parallel" || r.kind === "symmetry" || (r.kind === "perspective" && r.points !== 1);
                const hit = seg ? segDist(P, r.a, r.b) <= tol
                  : r.kind === "concentric" ? Math.abs(Math.hypot(P.x - r.a.x, P.y - r.a.y) - Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y)) <= tol
                  : false;
                if (hit) rulerDrag = { kind: "move", id: r.id, grab: P, orig: r };
              }
              if (rulerDrag) useRulerUI.getState().set(rulerDrag.id);
              else rulerDrag = { kind: "new", start: P, id: newId(), moved: false };
            } else if (t.tool === "laserpen") {
              mode = "laserpen";
              renderer.laserPenStart(screenToWorld(useView.getState().camera, s.x, s.y));
            } else if (t.tool === "laser") {
              mode = "laser";
              renderer.laserPoint(s.x, s.y, true);
            } else if (t.tool === "tape") {
              mode = "tape";
              shapeStart = screenToWorld(useView.getState().camera, s.x, s.y);
              shapeBox = null;
            } else if (t.tool === "frame") {
              mode = "frame";
              shapeStart = screenToWorld(useView.getState().camera, s.x, s.y);
              shapeBox = null;
            } else if (t.tool === "select" || t.tool === "lasso") {
              mode = "select";
              selectCtl.start(s, t.tool === "lasso");
            } else if (isLinearTool(t.tool)) {
              mode = "linear";
              linType = t.tool;
              linStart = screenToWorld(useView.getState().camera, s.x, s.y);
              linEl = null;
              linDragLen = 0;
              linEls = selectActivePage(useDoc.getState()).elements;
              linById = new Map(linEls.map((e) => [e.id, e]));
              const startShape = linType === "arrow" ? bindableAt(linEls, linStart, bindTol()) : null;
              linStartBind = startShape ? makeBinding(startShape, linStart) : null;
              linEndBind = null;
            } else if (isShapeTool(t.tool)) {
              mode = "shape";
              shapeType = t.tool;
              shapeStart = screenToWorld(useView.getState().camera, s.x, s.y);
              shapeBox = null;
            } else {
              mode = "ink";
              eraserInk = s.eraserTip || t.tool === "eraser";
              if (eraserInk) eraseMode = t.eraserMode;
              effectInk = !eraserInk && t.tool === "blur";
              startFilters(s);
              raw = { x: s.x, y: s.y, p: s.pressure, t: s.time };
              const pg0 = selectActivePage(useDoc.getState());
              const p0 = worldPoint(s.x, s.y, s.pressure);
              guide = null;
              if (t.rulersSnap && pg0.rulers?.length) {
                const z = useView.getState().camera.zoom;
                const g = beginGuide(pg0.rulers, p0, 24 / z, 10 / z);
                if (g.constrained || g.copies.length) guide = eraserInk || effectInk ? { ...g, copies: [] } : g;
              }
              points = [guided(p0)];
              pickFor(points[0], s.x, s.y);
              pickLast = { x: s.x, y: s.y };
              const lid = activeLayerId(pg0);
              renderer.beginLive(inkStyle(), lid, !!pg0.layers.find((l) => l.id === lid)?.alphaLock);
              if (guide?.copies.length) renderer.setLiveCopies(guide.copies);
              renderer.updateLive(points);
              holdAt = null;
              if (!eraserInk && !effectInk && !guide?.constrained) armHold(s.x, s.y);
            }
          },

          drawMove(samples, predicted) {
            if (mode === "text") return;
            if (mode === "graph" && graphFrom) {
              const s = samples[samples.length - 1];
              if (!graphMoved && Math.hypot(s.x - graphStart.x, s.y - graphStart.y) < 6) return;
              graphMoved = true;
              const cam = useView.getState().camera;
              graphEnd = screenToWorld(cam, s.x, s.y);
              const els = interactiveElements(selectActivePage(useDoc.getState()));
              const target = vertexAt(els, graphEnd, 6 / cam.zoom);
              const tip = target && target.id !== graphFrom.id ? target : makeVertex("", graphEnd, "ghost");
              const preview = makeEdge(graphFrom, tip, { directed: useGraphTool.getState().directed });
              renderer.previewElement(target && target.id !== graphFrom.id ? preview : { ...preview, endBinding: null, points: [preview.points[0], graphEnd] });
              bindHintUI(target && target.id !== graphFrom.id ? outlinePath(target) : null);
              return;
            }
            if (mode === "gradient" && gradA) {
              const s = samples[samples.length - 1];
              let P = screenToWorld(useView.getState().camera, s.x, s.y);
              if (s.shift) P = snapAngle(gradA, P);
              gradB = P;
              renderer.setWarpOverlay({ lines: [[gradA, gradB]], handles: [gradA, gradB] });
              return;
            }
            if (mode === "warp") {
              const s = samples[samples.length - 1];
              let P = screenToWorld(useView.getState().camera, s.x, s.y);
              const w = useWarp.getState();
              // Shift: anda só na horizontal ou vertical
              if (s.shift && w.handles[warpIdx]) { const h0 = w.handles[warpIdx]; P = Math.abs(P.x - h0.x) > Math.abs(P.y - h0.y) ? { x: P.x, y: h0.y } : { x: h0.x, y: P.y }; }
              moveHandle(warpIdx, P);
              return;
            }
            if (mode === "liquify" && liqBase) {
              const t = useTool.getState();
              const cam = useView.getState().camera;
              const r = t.liquifySize / 2 / cam.zoom;
              const page = selectActivePage(useDoc.getState());
              const live = new Set(interactiveElements(page).map((e) => e.id));
              let els = page.elements;
              for (const smp of samples) {
                const P = screenToWorld(cam, smp.x, smp.y);
                const d = liqLast ? { x: P.x - liqLast.x, y: P.y - liqLast.y } : { x: 0, y: 0 };
                liqLast = P;
                let changed = false;
                const next = els.map((e) => {
                  if (!live.has(e.id)) return e;
                  const n = liquifyElement(e, P, r, t.liquifyMode, t.liquifyStrength, d);
                  if (n !== e) changed = true;
                  return n;
                });
                if (changed) els = next;
              }
              if (els !== page.elements) useDoc.getState().previewElements(els);
              const last = samples[samples.length - 1];
              renderer.drawEraserCursor(last.x, last.y, t.liquifySize / 2);
              return;
            }
            if (mode === "ruler" && rulerDrag) {
              const s = samples[samples.length - 1];
              const cam = useView.getState().camera;
              const P = screenToWorld(cam, s.x, s.y);
              const d = rulerDrag;
              if (d.kind === "new") {
                if (!d.moved && Math.hypot(P.x - d.start.x, P.y - d.start.y) * cam.zoom < 5) return;
                d.moved = true;
                let to = P;
                if (s.shift) to = snapAngle(d.start, to);
                previewRulers([...(rulerBase ? rulersOf(rulerBase) : []), newRuler(d.id, d.start, to)]);
              } else {
                const rs = rulerBase ? rulersOf(rulerBase) : [];
                previewRulers(rs.map((r) => {
                  if (r.id !== d.id) return r;
                  if (d.kind === "handle") {
                    const other = d.h === "a" ? r.b : r.a;
                    return { ...r, [d.h]: s.shift && d.h !== "c" ? snapAngle(other, P) : P };
                  }
                  const dx = P.x - d.grab.x, dy = P.y - d.grab.y;
                  const mv = (q: Pt) => ({ x: q.x + dx, y: q.y + dy });
                  return { ...d.orig, a: mv(d.orig.a), b: mv(d.orig.b), ...(d.orig.c ? { c: mv(d.orig.c) } : {}) };
                }));
              }
              return;
            }
            if (mode === "laser") { samples.forEach((p) => renderer.laserPoint(p.x, p.y, true)); return; }
            if (mode === "laserpen") { const cam = useView.getState().camera; samples.forEach((p) => renderer.laserPenMove(screenToWorld(cam, p.x, p.y))); return; }
            if (mode === "select") {
              selectCtl.move(samples);
              return;
            }
            if (mode === "erase") {
              samples.forEach(eraseTo);
              return;
            }
            if (mode === "linear") {
              const s = samples[samples.length - 1];
              let to: Pt = screenToWorld(useView.getState().camera, s.x, s.y);
              if (s.shift) to = snapAngle(linStart, to); // Shift trava em passos de 15°
              // Seta: solta a ponta sobre uma forma para ligar (a ponta gruda no contorno).
              const endShape = linType === "arrow" ? bindableAt(linEls, to, bindTol()) : null;
              linEndBind = endShape ? makeBinding(endShape, to) : null;
              linDragLen = Math.hypot(to.x - linStart.x, to.y - linStart.y);
              linEl = solveArrow(
                {
                  ...makeLinear("preview", linType, linStart, to, {
                    stroke: style.color, strokeWidth: style.width, strokeStyle: style.lineStyle,
                    startHead: style.startHead, endHead: style.endHead, curved: style.curved,
                  }),
                  startBinding: linStartBind,
                  endBinding: linEndBind,
                },
                linById,
              );
              renderer.previewElement(linEl);
              bindHintUI(endShape ? outlinePath(endShape) : null);
              return;
            }
            if (mode === "shape" || mode === "frame" || mode === "tape") {
              const s = samples[samples.length - 1];
              const to = screenToWorld(useView.getState().camera, s.x, s.y);
              shapeBox = boxFromDrag(shapeStart, to, mode === "shape" && s.shift, s.alt);
              renderer.previewElement(
                mode === "tape"
                  ? makeShape("preview", "rect", shapeBox, { stroke: useTool.getState().tapeColor, strokeWidth: 1, strokeStyle: "solid", fill: useTool.getState().tapeColor, rounded: true })
                  : mode === "frame"
                  ? makeShape("preview", "rect", shapeBox, { stroke: "#5E6B7E", strokeWidth: 2, strokeStyle: "dashed", fill: null, rounded: true })
                  : shapeFrom("preview", shapeBox),
              );
              return;
            }
            let added = false;
            for (const s of samples) {
              raw = { x: s.x, y: s.y, p: s.pressure, t: s.time };
              if (s.pointerType === "pen") tilt = { tx: s.tiltX, ty: s.tiltY };
              for (const pt of smoothStep(raw)) {
                if (accept(pt)) {
                  points.push(pt);
                  added = true;
                  if (wantPick) {
                    const r = (style.width * getBrush(style.brush).size * useView.getState().camera.zoom) / 2;
                    pickFor(pt, s.x, s.y, s.x - pickLast.x, s.y - pickLast.y, r);
                    pickLast = { x: s.x, y: s.y };
                  }
                }
              }
            }
            if (added && !eraserInk && !effectInk && !guide?.constrained) { const last = samples[samples.length - 1]; armHold(last.x, last.y); }
            if (eraserInk) { const last = samples[samples.length - 1]; eraserCursor(last.x, last.y); }
            if (effectInk) { const last = samples[samples.length - 1]; const tt = useTool.getState(); tipCursor(last.x, last.y, tt.blurBrush, tt.blurSize / 2, "#FFFFFF", true); }
            if (added || predicted?.length) {
              // Previsão da caneta: só o traço ao vivo a enxerga (nunca entra em `points`).
              const ahead = predicted?.length ? predicted.map((q) => guided(worldPoint(q.x, q.y, smP))) : undefined;
              renderer.updateLive(points, ahead); // uma vez por evento, não por amostra
            }
          },

          drawEnd(endSample) {
            if (mode === "text") return;
            if (mode === "graph") {
              renderer.previewElement(null);
              const from = graphFrom;
              graphFrom = null;
              selectCtl.refresh();
              if (!from) return;
              if (!graphMoved) { useSel.getState().set([from.id]); selectCtl.refresh(); return; }
              const all = selectActivePage(useDoc.getState()).elements;
              const cam = useView.getState().camera;
              const target = vertexAt(interactiveElements(selectActivePage(useDoc.getState())), graphEnd, 6 / cam.zoom);
              const g = useGraphTool.getState();
              const src = from.vertex ? from : { ...from, vertex: true };
              let added: HirakuElement[];
              let edge: LinearElement;
              if (target && target.id !== from.id) {
                edge = makeEdge(src, target, { directed: g.directed, label: g.weighted ? "1" : undefined }, all);
                added = [edge];
              } else if (!target) {
                const v = makeVertex(nextVertexName(all), graphEnd);
                edge = makeEdge(src, v, { directed: g.directed, label: g.weighted ? "1" : undefined }, all);
                added = [v, edge];
              } else return; // soltou no próprio vértice
              useDoc.getState().addElements(added);
              useSel.getState().set([added[0].type === "node" ? added[0].id : from.id]);
              if (g.weighted) useEdgeLabel.getState().open(edge.id);
              return;
            }
            if (mode === "gradient") {
              renderer.setWarpOverlay(null);
              if (gradA && gradB) gradientFromTo(gradA, gradB);
              gradA = gradB = null;
              return;
            }
            if (mode === "warp") { warpIdx = -1; return; }
            if (mode === "liquify") {
              if (liqBase) useDoc.getState().endPreview(liqBase); // o gesto inteiro = um passo de desfazer
              liqBase = null; liqLast = null;
              return;
            }
            if (mode === "ruler") {
              const d = rulerDrag, base = rulerBase;
              rulerDrag = null; rulerBase = null;
              if (!d || !base) return;
              if (d.kind === "new" && !d.moved) {
                // toque sem arrastar: régua padrão centrada no toque
                const z = useView.getState().camera.zoom, k = useTool.getState().rulerKind, L = 220 / z;
                const r = k === "symmetry" ? newRuler(d.id, d.start, { x: d.start.x, y: d.start.y - L })
                  : k === "perspective" && useTool.getState().rulerPoints !== 1 ? newRuler(d.id, { x: d.start.x - L * 1.5, y: d.start.y }, { x: d.start.x + L * 1.5, y: d.start.y })
                  : newRuler(d.id, k === "line" || k === "parallel" ? { x: d.start.x - L / 2, y: d.start.y } : d.start, { x: d.start.x + L / 2, y: d.start.y });
                previewRulers([...rulersOf(base), r]);
              }
              if (d.kind === "new") useRulerUI.getState().set(d.id);
              endRulerPreview(base);
              return;
            }
            if (mode === "laser") { renderer.laserEnd(); return; }
            if (mode === "laserpen") { renderer.laserPenEnd(); return; }
            if (mode === "select") {
              selectCtl.end();
              return;
            }
            if (mode === "erase") {
              if (eraseMode === "pixel" || eraseMode === "intersect") {
                if (eraseBase) useDoc.getState().endPreview(eraseBase); // um único passo de desfazer
              } else {
                useDoc.getState().removeElements([...erased]);
              }
              erased = new Set();
              lastErase = null;
              eraseBase = null;
              eraseEls = null;
              renderer.setGhosts(extGhosts);
              return;
            }
            if (mode === "linear") {
              const min = 3 / useView.getState().camera.zoom; // clique sem arrastar não cria linha
              if (linEl && linDragLen >= min) useDoc.getState().addElement({ ...linEl, id: newId() });
              renderer.previewElement(null);
              linEl = null;
              selectCtl.refresh(); // tira o realce da forma-alvo
              return;
            }
            if (mode === "tape") {
              renderer.previewElement(null);
              const z = useView.getState().camera.zoom, t = useTool.getState();
              const box = shapeBox && shapeBox.w * z > 12 && shapeBox.h * z > 8 ? shapeBox : { x: shapeStart.x - 110, y: shapeStart.y - 20, w: 220, h: 40 };
              const el = blockAt({ kind: "tape", revealed: false, label: "", pattern: t.tapePattern, color: t.tapeColor }, box.x, box.y, box.w, box.h);
              useDoc.getState().addElement(el);
              shapeBox = null;
              return;
            }
            if (mode === "frame") {
              renderer.previewElement(null);
              const z = useView.getState().camera.zoom;
              if (shapeBox && shapeBox.w * z > 30 && shapeBox.h * z > 30) createFrameFromBox(shapeBox);
              else createFrameFromBox({ x: shapeStart.x - 240, y: shapeStart.y - 160, w: 480, h: 320 }); // clique: quadro padrão
              shapeBox = null;
              return;
            }
            if (mode === "shape") {
              const min = 2 / useView.getState().camera.zoom; // clique sem arrastar não cria forma
              if (shapeBox && (shapeBox.w >= min || shapeBox.h >= min)) {
                useDoc.getState().addElement(shapeFrom(newId(), shapeBox));
              }
              renderer.previewElement(null);
              shapeBox = null;
              return;
            }
            // pointerup pode chegar depois do último pointermove (muito comum em tablet).
            // Incluí-lo evita que o traço termine atrás do cursor ou com uma ponta artificial.
            if (endSample) {
              const finalPressure = endSample.pointerType === "pen" && endSample.pressure === 0.5 ? raw.p : endSample.pressure;
              raw = { x: endSample.x, y: endSample.y, p: finalPressure, t: endSample.time };
              for (const pt of smoothStep(raw)) if (accept(pt)) points.push(pt);
              // Linha de chegada: com catch-up a ponta alcança o cursor e o traço termina EXATAMENTE onde a caneta soltou.
              if (engineCfg.catchUp) {
                for (const q of stab?.finish({ x: raw.x, y: raw.y, p: raw.p, t: raw.t }, true) ?? []) {
                  const pt = guided(worldPoint(q.x, q.y, smP));
                  if (accept(pt)) points.push(pt);
                }
                const exactEnd = guided(worldPoint(raw.x, raw.y, smP));
                if (accept(exactEnd)) points.push(exactEnd);
              }
            }
            const ruled = !!guide?.constrained;
            const copies = guide?.copies ?? [];
            guide = null;
            const held = ruled ? null : holdShape;
            clearTimeout(holdTimer); holdTimer = undefined; holdShape = null; holdAt = null;
            if (held) renderer.previewElement(null);
            // rabisco em vai-e-vem por cima de algo = apagar
            if (!held && !ruled && !eraserInk && !effectInk && useTool.getState().scribbleErase && isScribble(points)) {
              const cam = useView.getState().camera;
              const targets = scribbleTargets(points, interactiveElements(selectActivePage(useDoc.getState())), Math.max(style.width, 6 / cam.zoom));
              if (targets.length) {
                useDoc.getState().removeElements(targets);
                pickSeq++; renderer.endLive();
                points = [];
                useUI.getState().showToast(targets.length === 1 ? "Rabisco apagou 1 item (Ctrl+Z desfaz)." : `Rabisco apagou ${targets.length} itens (Ctrl+Z desfaz).`);
                return;
              }
            }
            const shaped = held ?? (!eraserInk && !effectInk && !ruled && !copies.length && points.length > 3 && useTool.getState().recognize ? recognizedElements(points, style) : null);
            if (shaped) {
              useDoc.getState().addElements(shaped);
            } else if (points.length) {
              const ink = inkStyle();
              const make = (pts: InkPoint[]): StrokeElement => ({
                id: newId(),
                type: "stroke",
                points: pts,
                color: ink.color,
                width: ink.width,
                sens: ink.sens,
                taper: ink.taper,
                brush: ink.brush,
                opacity: ink.opacity,
                dyn: ink.dyn,
              });
              // simetria: o traço e as cópias entram juntos (um passo de desfazer)
              if (copies.length) useDoc.getState().addElements([make(points), ...copies.map((f) => make(points.map(f)))]);
              else useDoc.getState().addElement(make(points));
            }
            // Primeiro grava no documento (o sync desenha o traço final), depois limpa o ao vivo.
            pickSeq++; renderer.endLive();
            points = [];
            eraserInk = false;
            effectInk = false;
          },

          drawCancel() {
            if (mode === "text") return;
            if (mode === "graph") { renderer.previewElement(null); graphFrom = null; selectCtl.refresh(); return; }
            if (mode === "ruler") { if (rulerBase) useDoc.getState().cancelPreview(rulerBase); rulerBase = null; rulerDrag = null; return; }
            if (mode === "gradient") { renderer.setWarpOverlay(null); gradA = gradB = null; return; }
            if (mode === "warp") { warpIdx = -1; return; }
            if (mode === "liquify") { if (liqBase) useDoc.getState().cancelPreview(liqBase); liqBase = null; liqLast = null; return; }
            if (mode === "laser") { renderer.laserEnd(); return; }
            if (mode === "laserpen") { renderer.laserPenEnd(); return; }
            if (mode === "select") {
              selectCtl.cancel();
              return;
            }
            if (mode === "erase") {
              if ((eraseMode === "pixel" || eraseMode === "intersect") && eraseBase) useDoc.getState().cancelPreview(eraseBase);
              erased = new Set();
              lastErase = null;
              eraseBase = null;
              eraseEls = null;
              renderer.setGhosts(extGhosts);
            } else if (mode === "shape" || mode === "linear" || mode === "frame" || mode === "tape") {
              renderer.previewElement(null);
              shapeBox = null;
              linEl = null;
              selectCtl.refresh();
            } else {
              clearHold(); holdAt = null;
              guide = null;
              pickSeq++; renderer.endLive();
              points = [];
              eraserInk = false;
            effectInk = false;
            }
          },

          pan(dx, dy) {
            const v = useView.getState();
            v.setCamera(panBy(v.camera, dx, dy));
          },
          zoom(factor, cx, cy) {
            const v = useView.getState();
            v.setCamera(zoomAt(v.camera, factor, cx, cy));
          },

          contextTap(s) {
            // Com algo selecionado: configurações do que está selecionado. Sem seleção: da ferramenta atual.
            const ids = useSel.getState().ids;
            let panel = "paper";
            if (ids.length) {
              const el = selectActivePage(useDoc.getState()).elements.find((x) => x.id === ids[0]);
              const type = el?.type;
              panel = type === "text" ? "text" : type === "node" || type === "frame" ? "map" : type === "stroke" ? "brush" : "shape";
            } else {
              const tl = useTool.getState().tool;
              panel =
                tl === "pen" ? "brush" : tl === "eraser" ? "eraser" : tl === "text" ? "text" :
                tl === "mindmap" || tl === "frame" ? "map" : isShapeTool(tl) || isLinearTool(tl) ? "shape" : "paper";
            }
            useUI.getState().requestPanel(panel, s.clientX, s.clientY);
          },

          hover(s) {
            const t = useTool.getState();
            if (t.tool === "eraser" || s.eraserTip) eraserCursor(s.x, s.y);
            else if (t.tool === "liquify" && s.pointerType !== "touch") renderer.drawEraserCursor(s.x, s.y, t.liquifySize / 2);
            else if (t.tool === "blur" && s.pointerType !== "touch") tipCursor(s.x, s.y, t.blurBrush, t.blurSize / 2, "#FFFFFF", true);
            else if (t.tool === "pen" && !t.picking && useTheme.getState().brushCursor && s.pointerType !== "touch") {
              const b = getBrush(t.brush);
              tipCursor(s.x, s.y, b.id, (t.width * b.size * useView.getState().camera.zoom) / 2, t.color, false);
            } else renderer.hideEraserCursor();
            if (t.tool === "select") selectCtl.hover(s);
            if (t.tool === "laser") renderer.laserPoint(s.x, s.y, false);
          },
          hoverEnd() {
            renderer.hideEraserCursor();
            renderer.laserHide();
            selectCtl.hoverEnd();
          },
        },
        {
          getTool: () => useTool.getState().tool,
          // Com Selecionar, o dedo seleciona/arrasta; pan e zoom ficam com 2 dedos.
          getView: () => { const v = useView.getState(); return { rot: v.rot, flip: v.flip }; },
          getFingerDraws: () => useTool.getState().fingerDraws || ["select", "mindmap", "frame", "laser", "laserpen", "tape", "ruler"].includes(useTool.getState().tool),
        },
      );
    })();

    return () => {
      disposed = true;
      host.removeEventListener("wheel", onWheel, { capture: true });
      host.removeEventListener("dragover", onDragOver as EventListener);
      host.removeEventListener("drop", onDrop as EventListener);
      unsubs.forEach((u) => u());
      input?.destroy();
      renderer.destroy();
    };
  }, []);

  return (
    <div ref={hostRef} className="canvas-host" style={hostStyle}>
      <canvas ref={canvasRef} tabIndex={0} className={`canvas ${tool}${picking ? " pick" : ""}`} />
      <EmbedLayer />
    </div>
  );
}

/**
 * Vista girada/espelhada (0.21, como "Girar tela" do Clip Studio): só CSS no contêiner — o desenho e as coordenadas do mundo
 * não mudam (InputController desfaz o giro nos pontos). Girada, o contêiner vira um quadrado do tamanho da diagonal da janela
 * para cobrir os cantos; a câmera é deslocada para a vista não "pular" quando o tamanho muda.
 */
function useViewTransform(): CSSProperties | undefined {
  const rot = useView((s) => s.rot);
  const flip = useView((s) => s.flip);
  const [win, setWin] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setWin({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const D = rot ? Math.ceil(Math.hypot(win.w, win.h)) : 0;
  const off = rot ? { x: (D - win.w) / 2, y: (D - win.h) / 2 } : { x: 0, y: 0 };
  const prev = useRef(off);
  useEffect(() => {
    const dx = off.x - prev.current.x, dy = off.y - prev.current.y;
    prev.current = off;
    if (dx || dy) { const v = useView.getState(); v.setCamera(panBy(v.camera, dx, dy)); }
  }, [off.x, off.y]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rot && !flip) return undefined;
  const transform = `rotate(${rot}deg)${flip ? " scaleX(-1)" : ""}`;
  return rot ? { inset: "auto", left: -off.x, top: -off.y, width: D, height: D, transform } : { transform };
}
