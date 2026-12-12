// Renderização com PixiJS (WebGL). Só DESENHA o modelo; nunca altera o documento.
// Camadas (de baixo para cima): papel (tela) → mundo [elementos + ao vivo] → seleção (tela) → cursor (tela).
import type { TipOutline } from "./tipCursor";
import { Snapshot, sceneChanged, setActiveRenderer } from "./sceneRegistry";
import { AlphaFilter, Application, Container, Graphics, Matrix, Rectangle, RenderTexture, RendererType, Text, Sprite, Texture, TilingSprite } from "pixi.js";
import { bootAntialias, onPerfChange, perf, renderResolution } from "../core/perf";
import { onTextureReady } from "./assetTextures";
import { CLIP_BLEND, needsBackBuffer, pixiBlend } from "./blendModes";
import { clipUnits } from "../core/layerPro";
import { Camera, defaultCamera } from "../core/camera";
import { DEFAULT_BACKGROUND, Layer, HirakuElement, NodeElement, InkPoint, LinearElement, PaperKind, ShapeElement, isLinear, isShape } from "../core/model";
import { Affine, SelectionUI, frameCornersScreen, handlePositions } from "../core/selection";
import { Pt } from "../core/shapes";
import { FONT_CSS, LINE_HEIGHT, measureLines } from "../core/text";
import { drawLinearElement, drawShapeElement } from "./shapeDraw";
import { linearPath, pathMidpoint } from "../core/linear";
import { decimateForPreview } from "../core/ink";
import { MARGIN_COLOR, PaperLayer, autoLineColor, drawPaperPattern, layerAlpha } from "../core/paper";
import { paintFrame, paintNode } from "./mindDraw";
import { InkNode, InkStyle, drawStrokeElement, setInkRenderer, setInkZoom } from "./strokeDraw";
import { clampPage, clampScroll, fitContain, parseYouTube, scrollLayout, visiblePages, youtubeThumb } from "../core/embed";
import { useEmbedView } from "../core/embedView";
import { clearImageTextures, loadImageTexture, peekImageTexture } from "./imageTexture";
import { figurePrims } from "../core/figures";
import { paintBlock } from "./blockPaint";
import { AlgoOverlay } from "../core/algoView";
import { arrowHead } from "./figureSvg";
import { drawRulers } from "./rulerDraw";
import type { Ruler } from "../core/rulers";

const LINE = "#1B2233";
const INDIGO = "#2F4B8F"; // padrão; o usuário troca em Aparência (setLook)

/** Graphics para traços/formas/linhas; Container (com um Text dentro) para textos. */
interface Node {
  g: Container;
  el: HirakuElement;
  /** Versão em pré-visualização (arrastar um ramo): o desenho dos filhos usa esta em vez de `el`. */
  view?: HirakuElement;
  /** Dependências do desenho (pai, raiz, nº de filhos): mudou → repinta. */
  dep?: unknown[];
}


const sameDep = (a?: unknown[], b?: unknown[]) => a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));

const drawEl = (g: Graphics, el: HirakuElement) => {
  if (isLinear(el)) drawLinearElement(g, el);
  else if (isShape(el)) drawShapeElement(g, el);
};

export class Renderer {
  /** Desenho sob demanda (0.19.2): só renderiza quando algo mudou (+ uma garantia a cada 250 ms). */
  private dirty = true;
  private lastRender = 0;
  private offPerf: (() => void) | null = null;
  /** Tamanho (px do canvas) da foto da página congelada. */
  private freezeW = 0;
  private freezeH = 0;
  /** Fundo "congelado" enquanto se desenha um traço: a página inteira vira uma textura do tamanho da tela e,
   *  a cada quadro, só o traço ao vivo é redesenhado por cima (custo independe de quantos traços há na página). */
  private freezeCanvas: HTMLCanvasElement | null = null;
  private freezeTex: Texture | null = null;
  private freezeSprite = new Sprite();
  private frozen: { c: Container; v: boolean }[] | null = null;

  constructor() {
    // Todo método público/privado marca a tela como "suja": qualquer mudança vinda de fora (ou de um carregamento
    // assíncrono que chama um método) agenda um quadro. Assim não é preciso lembrar de marcar em cada lugar.
    const proto = Renderer.prototype as unknown as Record<string, unknown>;
    for (const k of Object.getOwnPropertyNames(proto)) {
      if (k === "constructor" || k === "init" || k === "frame") continue;
      const d = Object.getOwnPropertyDescriptor(proto, k);
      if (!d || typeof d.value !== "function") continue;
      const fn = d.value as (...a: unknown[]) => unknown;
      (this as unknown as Record<string, unknown>)[k] = function (this: Renderer, ...a: unknown[]) { this.dirty = true; return fn.apply(this, a); };
    }
  }

  private app = new Application();
  private paperLayer = new Graphics();
  /** Caderno com páginas: folha (sombra + cor do papel) num contêiner com a transformação do mundo, abaixo do padrão. */
  private sheetLayer = new Graphics();
  /** Xadrez da folha transparente (0.18): em espaço de TELA, quadrados de tamanho fixo como no Photoshop. */
  private checker: TilingSprite | null = null;
  private transparent = false;
  private paperMask = new Graphics();
  private elementsMask = new Graphics();
  private sheet: { w: number; h: number } | null = null;
  /** Cores da interface no quadro (0.13): seleção, guias e mesa (null = automática). */
  private look: { sel: string; guide: string; desk: string | null } = { sel: INDIGO, guide: "#E0197D", desk: null };
  private world = new Container();
  /** Uma pilha por camada da página: [quadros (sempre abaixo), resto]. Ordem dos filhos = ordem das camadas. */
  private layerRoot = new Container();
  private layerBox = new Map<string, { root: Container; frames: Container; committed: Container }>();
  /** Máscara de recorte (0.19): um contêiner por base com camadas recortadas (base + recortadas, desenhado à parte). */
  private clipBox = new Map<string, Container>();
  private live = new Graphics();
  /** Execução de algoritmo: anéis, arestas e etiquetas por cima dos elementos (mundo), fora do documento. */
  private algoLayer = new Container();
  private liveInk = new InkNode();
  /** Cópias da simetria durante o traço (0.22): uma por transformação, mesmos pontos transformados. */
  private liveCopies = new Container();
  private copyFns: ((p: InkPoint) => InkPoint)[] = [];
  /** Réguas da página (0.22), por cima dos elementos. */
  private rulerLayer = new Graphics();
  private rulers: Ruler[] = [];
  private rulerActive: string | null = null;
  private rulerSnap = true;
  private rulerEditing = false;
  /** Deformar (0.25): contorno/grade e alças, em coordenadas do mundo. */
  private warpLayer = new Graphics();
  private warp: { lines: Pt[][]; handles: Pt[] } | null = null;
  private selLayer = new Graphics();
  private overlay = new Graphics();
  /** Ponteiro laser: rastro que some sozinho (tela), nunca vai para o documento. */
  private laserLayer = new Graphics();
  private laser: { x: number; y: number; t: number }[] = [];
  private laserDown = false;
  private laserCursor: Pt | null = null;
  private laserSeen = 0;
  private laserOpt = { color: "#FF3B30", trail: 450, hold: 1500 };
  private penStrokes: Pt[][] = [];
  private penLast = 0;
  private laserDirty = false;

  private nodes = new Map<string, Node>();
  private ghosts = new Set<string>();
  private liveStyle: InkStyle | null = null;
  private pendingLivePoints: InkPoint[] | null = null;
  private liveDirty = false;
  private selUI: SelectionUI | null = null;
  private hiddenId: string | null = null;
  private resTimer: ReturnType<typeof setTimeout> | undefined;

  private cam: Camera = defaultCamera();
  private paper: { kind: PaperKind; bg: string; scale: number; line: string | null } = { kind: "blank", bg: DEFAULT_BACKGROUND, scale: 1, line: null };
  private paperSize = { w: 0, h: 0 };
  ready = false;

  async init(canvas: HTMLCanvasElement, host: HTMLElement) {
    await this.app.init({
      canvas,
      resizeTo: host,
      background: DEFAULT_BACKGROUND,
      preference: "webgl",
      // modos de mesclagem avançados das camadas (0.19) leem o que já está desenhado embaixo
      // ligado só quando alguma camada usa um modo avançado (`syncLayers`): custa uma cópia da tela inteira por quadro
      useBackBuffer: false,
      antialias: bootAntialias,
      resolution: renderResolution(perf.resolution, window.devicePixelRatio || 1),
      autoDensity: true,
      powerPreference: "high-performance",
    });
    // eventos do Pixi (0.34): só o clique dos cartões de link/arquivo. Sem isto o Pixi testava TODOS os objetos da página a cada
    // movimento do ponteiro (hitTestMove), custo que crescia com o desenho.
    const ev = (this.app.renderer as unknown as { events?: { features: { move: boolean; globalMove: boolean; wheel: boolean } } }).events;
    if (ev) { ev.features.move = false; ev.features.globalMove = false; ev.features.wheel = false; }
    this.world.addChild(this.elementsMask, this.layerRoot, this.algoLayer, this.rulerLayer, this.live, this.liveInk, this.liveCopies, this.warpLayer);
    this.checker = new TilingSprite({ texture: checkerTexture(), width: 1, height: 1 });
    this.checker.visible = false;
    this.app.stage.addChild(this.sheetLayer, this.checker, this.paperMask, this.paperLayer, this.world, this.selLayer, this.overlay, this.laserLayer);
    onTextureReady(() => this.repaintPendingInk());
    // Desenho sob demanda: tira o render automático do Pixi e decide no `frame`.
    this.app.ticker.remove(this.app.render, this.app);
    this.freezeSprite.visible = false;
    this.app.stage.addChildAt(this.freezeSprite, 0);
    // Redesenha o papel se a janela mudar de tamanho.
    this.app.ticker.add(() => {
      const { width, height } = this.app.screen;
      if (width !== this.paperSize.w || height !== this.paperSize.h) { this.drawPaper(); this.drawRulerLayer(); }
      if (this.laserActive) this.drawLaser();
      else if (this.laserDirty) { this.laserDirty = false; this.laserLayer.clear(); this.dirty = true; }
      // Eventos de ponteiro podem chegar muito mais rápido que a tela. Agrupa-os por frame:
      // evita redesenhar o polígono completo dezenas/centenas de vezes entre dois frames.
      if (this.liveDirty && this.liveStyle && this.pendingLivePoints) {
        this.liveDirty = false;
        // Mesma geometria durante o gesto e depois de soltar: nada "salta" no pointerup.
        const pts = decimateForPreview(this.pendingLivePoints);
        this.liveInk.setStroke(pts, this.liveStyle);
        for (let i = 0; i < this.copyFns.length; i++) (this.liveCopies.children[i] as InkNode).setStroke(pts.map(this.copyFns[i]), this.liveStyle);
        this.dirty = true;
      }
      // leitura da cor do papel (pincel que mistura): precisa de um quadro desenhado NESTE tique
      const picking = this.picks.length > 0;
      if (picking) this.dirty = true;
      this.frame();
      if (picking) this.flushPicks();
    });
    // resolução do quadro muda na hora (Configurações → Desempenho)
    this.offPerf = onPerfChange((p) => {
      const res = renderResolution(p.resolution, window.devicePixelRatio || 1);
      if (Math.abs(this.app.renderer.resolution - res) < 0.01) return;
      this.unfreeze();
      this.app.renderer.resize(this.app.screen.width, this.app.screen.height, res);
      this.drawPaper(); this.drawRulerLayer();
      this.dirty = true;
    });
    this.ready = true;
    setActiveRenderer(this);
    setInkRenderer(this.app.renderer as never);
  }

  // ---------------- câmera e papel ----------------

  setCamera(cam: Camera) {
    this.unfreeze();
    this.cam = cam;
    this.world.position.set(cam.x, cam.y);
    this.world.scale.set(cam.zoom);
    setInkZoom(cam.zoom);
    this.sheetLayer.position.set(cam.x, cam.y);
    this.sheetLayer.scale.set(cam.zoom);
    this.drawPaper();
    this.drawSelection();
    this.drawRulerLayer();
    this.drawWarpLayer();
    this.scheduleTextRes();
  }

  setWarpOverlay(o: { lines: Pt[][]; handles: Pt[] } | null) {
    this.warp = o;
    this.drawWarpLayer();
  }
  private drawWarpLayer() {
    const g = this.warpLayer;
    g.clear();
    if (!this.warp) return;
    const z = this.cam.zoom;
    for (const l of this.warp.lines) {
      if (l.length < 2) continue;
      g.moveTo(l[0].x, l[0].y);
      for (let i = 1; i < l.length; i++) g.lineTo(l[i].x, l[i].y);
    }
    g.stroke({ width: 1.25 / z, color: 0x7b61ff, alpha: 0.9 });
    const r = 6 / z;
    for (const h of this.warp.handles) g.rect(h.x - r, h.y - r, r * 2, r * 2);
    g.fill({ color: 0xffffff });
    for (const h of this.warp.handles) g.rect(h.x - r, h.y - r, r * 2, r * 2);
    g.stroke({ width: 1.5 / z, color: 0x7b61ff });
  }

  /** Réguas da página (0.22): `active` realça uma; `snap` = encaixe geral ligado (desligado = cinza). */
  setRulers(rulers: Ruler[] | undefined, active: string | null, snap: boolean, editing = false) {
    this.rulers = rulers ?? [];
    this.rulerEditing = editing;
    this.rulerActive = active;
    this.rulerSnap = snap;
    this.drawRulerLayer();
  }

  private drawRulerLayer() {
    if (!this.ready) return;
    if (!this.rulers.length) { if (this.rulerLayer.visible) { this.rulerLayer.clear(); this.rulerLayer.visible = false; } return; }
    this.rulerLayer.visible = true;
    const { width, height } = this.app.screen;
    const c = this.cam;
    drawRulers(this.rulerLayer, this.rulers, this.rulerActive,
      { x0: -c.x / c.zoom, y0: -c.y / c.zoom, x1: (width - c.x) / c.zoom, y1: (height - c.y) / c.zoom, zoom: c.zoom }, this.rulerSnap, this.rulerEditing);
  }

  /** Simetria: cópias do traço ao vivo (chame depois de `beginLive`). */
  setLiveCopies(fns: ((p: InkPoint) => InkPoint)[]) {
    this.copyFns = fns;
    while (this.liveCopies.children.length < fns.length) this.liveCopies.addChild(new InkNode());
    this.liveCopies.children.forEach((n, i) => {
      n.visible = i < fns.length;
      if (i < fns.length && this.liveStyle) (n as InkNode).setStroke([], this.liveStyle);
    });
  }

  setPaper(kind: PaperKind, bg: string, scale = 1, line: string | null = null) {
    const p = this.paper;
    if (kind === p.kind && bg === p.bg && scale === p.scale && line === p.line) return;
    this.paper = { kind, bg, scale, line };
    this.applySheet();
  }

  /** Folha com fundo transparente: xadrez no lugar da cor do papel. */
  setTransparent(on: boolean) {
    if (on === this.transparent) return;
    this.transparent = on;
    if (this.ready) this.applySheet();
  }

  /** Folha de tamanho fixo (caderno com páginas) ou null (quadro infinito). */
  setSheet(size: { w: number; h: number } | null) {
    const cur = this.sheet;
    if ((!cur && !size) || (cur && size && cur.w === size.w && cur.h === size.h)) return;
    this.sheet = size ? { w: size.w, h: size.h } : null;
    this.applySheet();
  }

  private applySheet() {
    const { bg } = this.paper;
    const s = this.sheet;
    const g = this.sheetLayer;
    g.clear();
    this.elementsMask.clear();
    if (!s) {
      this.app.renderer.background.color = bg;
      this.paperLayer.mask = null;
      this.layerRoot.mask = null;
      this.paperMask.visible = false;
      this.elementsMask.visible = false;
    } else {
      // mesa ao redor: um tom abaixo do papel (escura com papel escuro)
      const dark = autoLineColor(bg) !== "#1B2233";
      this.app.renderer.background.color = this.look.desk ?? (dark ? "#0E1016" : "#D5DAE3");
      for (const [d, a] of [[18, 0.05], [10, 0.07], [4, 0.1]] as const) g.roundRect(-d / 2 + 2, -d / 2 + 6, s.w + d, s.h + d, 6).fill({ color: "#0B1020", alpha: a });
      if (!this.transparent) g.rect(0, 0, s.w, s.h).fill({ color: bg });
      this.elementsMask.rect(0, 0, s.w, s.h).fill({ color: 0xffffff });
      this.elementsMask.visible = true;
      this.layerRoot.mask = this.elementsMask;
      this.paperMask.visible = true;
      this.paperLayer.mask = this.paperMask;
    }
    this.drawPaper();
  }

  /** O papel é desenhado em espaço de TELA (só o que está visível) com nível de detalhe por zoom (core/paper.ts). */
  private drawPaper() {
    const g = this.paperLayer;
    const W = this.app.screen.width;
    const H = this.app.screen.height;
    this.paperSize = { w: W, h: H };
    g.clear();
    const ck = this.checker;
    if (ck) {
      ck.visible = false;
      if (this.sheet && this.transparent) {
        const c = this.cam;
        const x0 = Math.max(0, c.x), y0 = Math.max(0, c.y);
        const x1 = Math.min(W, c.x + this.sheet.w * c.zoom), y1 = Math.min(H, c.y + this.sheet.h * c.zoom);
        if (x1 > x0 && y1 > y0) {
          ck.visible = true;
          ck.position.set(x0, y0);
          ck.width = x1 - x0; ck.height = y1 - y0;
          ck.tilePosition.set(c.x - x0, c.y - y0);
        }
      }
    }
    if (this.sheet) {
      const c = this.cam;
      this.paperMask.clear().rect(c.x, c.y, this.sheet.w * c.zoom, this.sheet.h * c.zoom).fill({ color: 0xffffff });
    }
    const { kind, bg, scale, line } = this.paper;
    if (kind === "blank") return;
    const color = line ?? autoLineColor(bg);
    const dark = autoLineColor(bg) !== "#1B2233";
    const snap = (v: number) => Math.round(v) + 0.5;
    const layers: number[][] = [[], [], []];
    const dots: number[] = [];
    drawPaperPattern(kind, this.cam, W, H, {
      line: (x1, y1, x2, y2, layer: PaperLayer) => {
        // retas horizontais/verticais caem no meio do pixel (nítidas); diagonais ficam como estão
        if (x1 === x2) { x1 = x2 = snap(x1); } else if (y1 === y2) { y1 = y2 = snap(y1); }
        layers[layer].push(x1, y1, x2, y2);
      },
      dot: (x, y, r) => dots.push(x, y, r),
    }, { scale, sheetH: this.sheet?.h });
    layers.forEach((arr, layer) => {
      if (!arr.length) return;
      for (let i = 0; i < arr.length; i += 4) g.moveTo(arr[i], arr[i + 1]).lineTo(arr[i + 2], arr[i + 3]);
      const accent = layer === 2;
      g.stroke({
        width: accent ? 1.5 : 1,
        color: accent && (kind === "margin" || kind === "header" || kind === "cornell") ? MARGIN_COLOR : color,
        alpha: layerAlpha(layer as PaperLayer, dark),
      });
    });
    if (dots.length) {
      for (let i = 0; i < dots.length; i += 3) g.circle(dots[i], dots[i + 1], dots[i + 2]);
      g.fill({ color, alpha: layerAlpha("dot", dark) });
    }
  }

  // ---------------- elementos gravados ----------------

  /** Reconcilia os nós do Pixi com a lista de elementos. Elementos são imutáveis: referência nova = redesenhar. */
  syncPage(elements: HirakuElement[], layers: Layer[] = [], hidden: Set<string> = new Set()) {
    this.unfreeze();
    const boxes = this.syncLayers(layers);
    const firstLayer = layers[0]?.id ?? "";
    const boxOf = (el: HirakuElement) => boxes.get(el.layerId && boxes.has(el.layerId) ? el.layerId : firstLayer)!;
    const alive = new Set<string>();
    // contexto de mapa: pai, raiz e nº de filhos (só calculado se houver nós)
    const byId = new Map<string, HirakuElement>();
    const kids = new Map<string, number>();
    let hasNodes = false;
    for (const el of elements) {
      byId.set(el.id, el);
      if (el.type === "node") {
        hasNodes = true;
        if (el.parentId) kids.set(el.parentId, (kids.get(el.parentId) ?? 0) + 1);
      }
    }
    const eraseIn = new Set<{ root: Container }>();
    let anyLock = false;
    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      alive.add(el.id);
      let n = this.nodes.get(el.id);
      const dep = hasNodes && el.type === "node" ? this.nodeDep(el, byId, kids) : undefined;
      if (!n) {
        const g = el.type === "text" || el.type === "node" || el.type === "frame" || el.type === "attachment" || isLinear(el) ? new Container() : el.type === "stroke" ? new InkNode() : new Graphics();
        // só cartões de link/arquivo recebem clique (paint liga neles): o resto sai do teste de toque do Pixi (0.34)
        if (el.type !== "attachment") { g.eventMode = "none"; g.interactiveChildren = false; }
        n = { g, el, dep };
        this.nodes.set(el.id, n);
        this.paint(g, el, n);
      } else if (n.el !== el || !sameDep(n.dep, dep)) {
        n.g.setFromMatrix(new Matrix()); // descarta qualquer pré-visualização por matriz
        n.g.alpha = 1;
        n.el = el;
        n.view = undefined;
        n.dep = dep;
        this.paint(n.g, el, n);
      }
      // camada certa (o elemento pode ter mudado de camada) e ordem dentro dela (trazer para frente/enviar para trás)
      const box = boxOf(el);
      if (el.type === "stroke" && el.dyn?.erase) eraseIn.add(box);
      // travar transparência (0.24): só pinta onde a camada já tem conteúdo embaixo (source-atop dentro da camada isolada)
      const lockBlend = el.alphaLock ? CLIP_BLEND : "normal";
      if (el.alphaLock) { eraseIn.add(box); anyLock = true; }
      if (el.type === "stroke" && (el.dyn?.effect || needsBackBuffer(el.dyn?.blend))) anyLock = true; // desfocar/esfumar lê o que está embaixo (back buffer)
      if (n.g.blendMode !== lockBlend && (el.alphaLock || n.g.blendMode === CLIP_BLEND)) n.g.blendMode = lockBlend;
      const parent = el.type === "frame" ? box.frames : box.committed;
      if (n.g.parent !== parent) parent.addChild(n.g);
      if (n.g.zIndex !== i) n.g.zIndex = i;
      // objetos ocultos (por eles ou pelo grupo) e o texto em edição não aparecem
      const vis = !hidden.has(el.id) && el.id !== this.hiddenId;
      if (n.g.visible !== vis) n.g.visible = vis;
    }
    // borracha de pincel (0.20): a camada que tem traços-borracha é desenhada à parte, senão o "apagar" furaria o papel
    for (const b of boxes.values()) this.isolate(b.root, eraseIn.has(b) || (this.eraseLiveBox === b));
    if (anyLock) this.needBackBuffer();
    sceneChanged();
    for (const [id, n] of this.nodes) {
      if (!alive.has(id)) {
        n.g.destroy({ children: true });
        this.nodes.delete(id);
        this.ghosts.delete(id);
      }
    }
  }

  private needBackBuffer() {
    const bb = (this.app.renderer as unknown as { backBuffer?: { useBackBuffer: boolean } }).backBuffer;
    if (bb) bb.useBackBuffer = true;
  }
  /** Um filtro por camada isolada (0.34): sem antisserrilhado multiamostra no filtro (o conteúdo já vem suavizado). Em alguns
   *  drivers do WebKitGTK a textura multiamostra do filtro falhava e o "apagar" furava a tela inteira (borrão preto). */
  private isolateFilters = new WeakMap<Container, AlphaFilter>();
  private isolate(c: Container, on: boolean) {
    let f = this.isolateFilters.get(c);
    const has = !!f && !!c.filters && (c.filters as unknown[]).includes(f);
    if (on === has) return;
    if (on && !f) { f = new AlphaFilter({ alpha: 1, antialias: "off" }); this.isolateFilters.set(c, f); }
    c.filters = on ? [f!] : null;
  }
  /** Camada onde a borracha de pincel está apagando ao vivo (o traço ao vivo vai para dentro dela). */
  private eraseLiveBox: { root: Container; committed: Container } | null = null;

  /** Cria/remove/ordena os contêineres das camadas e aplica visibilidade e opacidade. */
  private syncLayers(layers: Layer[]) {
    const list: Layer[] = layers.length ? layers : [{ id: "", name: "", visible: true, locked: false, opacity: 1 }];
    const keep = new Set(list.map((l) => l.id));
    for (const [id, b] of this.layerBox) {
      if (keep.has(id)) continue;
      // os nós que estavam aqui são reaproveitados (mudam de camada) ou destruídos pelo syncPage: só solta os filhos
      for (const c of [...b.frames.children, ...b.committed.children]) c.removeFromParent();
      b.root.destroy({ children: true });
      this.layerBox.delete(id);
    }
    const boxOf = (l: Layer) => {
      let b = this.layerBox.get(l.id);
      if (!b) {
        const root = new Container();
        const frames = new Container();
        const committed = new Container();
        frames.sortableChildren = true;
        committed.sortableChildren = true;
        root.addChild(frames, committed);
        b = { root, frames, committed };
        this.layerBox.set(l.id, b);
      }
      return b;
    };
    const place = (c: Container, parent: Container, i: number) => {
      if (c.parent !== parent) parent.addChildAt(c, Math.min(i, parent.children.length));
      else if (parent.getChildIndex(c) !== i) parent.setChildIndex(c, Math.min(i, parent.children.length - 1));
    };
    const usedClips = new Set<string>();
    clipUnits(list).forEach((u, i) => {
      const base = boxOf(u.base);
      if (!u.clipped.length) {
        place(base.root, this.layerRoot, i);
        base.root.visible = u.base.visible;
        base.root.alpha = u.base.opacity;
        const blend = pixiBlend(u.base.blend);
        if (base.root.blendMode !== blend) base.root.blendMode = blend;
        return;
      }
      // base + recortadas desenhadas num contêiner próprio (filtro = textura à parte): o "recorte" só enxerga a base.
      // O modo de mesclagem e a visibilidade da base valem para o conjunto, como no Photoshop.
      usedClips.add(u.base.id);
      let g = this.clipBox.get(u.base.id);
      if (!g) { g = new Container(); g.filters = [new AlphaFilter({ alpha: 1, antialias: "off" })]; this.clipBox.set(u.base.id, g); }
      place(g, this.layerRoot, i);
      g.visible = u.base.visible;
      const gb = pixiBlend(u.base.blend);
      if (g.blendMode !== gb) g.blendMode = gb;
      place(base.root, g, 0);
      base.root.visible = true;
      base.root.alpha = u.base.opacity;
      if (base.root.blendMode !== "normal") base.root.blendMode = "normal";
      u.clipped.forEach((l, k) => {
        const b = boxOf(l);
        place(b.root, g!, k + 1);
        b.root.visible = l.visible;
        b.root.alpha = l.opacity;
        // máscara (0.24): o que está nela FURA a base (e as recortadas abaixo dela)
        const mb = l.mask ? "erase" : CLIP_BLEND;
        if (b.root.blendMode !== mb) b.root.blendMode = mb;
      });
    });
    for (const [id, g] of this.clipBox) {
      if (usedClips.has(id)) continue;
      for (const c of [...g.children]) if (c.parent === g) this.layerRoot.addChild(c);
      g.destroy();
      this.clipBox.delete(id);
    }
    // reordena: o laço acima pode ter deixado índices fora de ordem quando unidades mudaram de tamanho
    clipUnits(list).forEach((u, i) => {
      const c = this.clipBox.get(u.base.id) && u.clipped.length ? this.clipBox.get(u.base.id)! : this.layerBox.get(u.base.id)!.root;
      if (c.parent === this.layerRoot && this.layerRoot.getChildIndex(c) !== i) this.layerRoot.setChildIndex(c, i);
    });
    // a cópia da tela por quadro só quando algum modo de mesclagem precisa ler o que está embaixo
    const bb = (this.app.renderer as unknown as { backBuffer?: { useBackBuffer: boolean } }).backBuffer;
    // o recorte (`hm-clip`) também é um modo avançado: precisa da cópia mesmo dentro do contêiner isolado
    if (bb) bb.useBackBuffer = list.some((l) => l.visible && (needsBackBuffer(l.blend) || (l.clip && !l.mask)));
    return this.layerBox;
  }

  private nodeDep(el: NodeElement, byId: Map<string, HirakuElement>, kids: Map<string, number>): unknown[] {
    const parent = el.parentId ? byId.get(el.parentId) : undefined;
    let root: HirakuElement = parent?.type === "node" ? parent : el;
    for (let i = 0; i < 64 && root.type === "node" && root.parentId; i++) {
      const up = byId.get(root.parentId);
      if (!up || up.type !== "node") break;
      root = up;
    }
    return [parent, root, kids.get(el.id) ?? 0];
  }

  /** Pai/raiz/filhos de um nó de mapa para o desenho, preferindo as versões em pré-visualização. */
  private nodeCtx(el: NodeElement) {
    const look = (id?: string | null) => {
      const n = id ? this.nodes.get(id) : undefined;
      const e = n ? n.view ?? n.el : undefined;
      return e && e.type === "node" ? e : null;
    };
    const parent = look(el.parentId);
    let root: NodeElement = parent ?? el;
    for (let i = 0; i < 64 && root.parentId; i++) {
      const up = look(root.parentId);
      if (!up) break;
      root = up;
    }
    let kids = 0;
    if (el.collapsed) for (const n of this.nodes.values()) if (n.el.type === "node" && this.isDescendant(n.el, el.id)) kids++;
    return { parent, root: root === el && !parent ? el : root, kids, res: this.textRes() };
  }

  private isDescendant(n: NodeElement, ancestor: string): boolean {
    let cur: NodeElement | null = n;
    for (let i = 0; i < 64 && cur; i++) {
      const pid: string | null | undefined = cur.parentId;
      if (!pid) return false;
      if (pid === ancestor) return true;
      const up: Node | undefined = this.nodes.get(pid);
      cur = up && up.el.type === "node" ? up.el : null;
    }
    return false;
  }

  /** Pré-visualização barata: move/gira/escala o nó sem redesenhar (null restaura). */
  setNodeMatrix(id: string, m: Affine | null) {
    const n = this.nodes.get(id);
    if (n) n.g.setFromMatrix(m ? new Matrix(m.a, m.b, m.c, m.d, m.e, m.f) : new Matrix());
  }

  /** Redesenha um nó com outra versão do elemento (null = volta ao original). */
  redrawNode(id: string, el: HirakuElement | null) {
    const n = this.nodes.get(id);
    if (!n) return;
    n.g.setFromMatrix(new Matrix());
    n.view = el ?? undefined;
    this.paint(n.g, el ?? n.el, n);
  }

  /** Desenha o elemento no nó (Graphics) ou monta o Text (Container). */
  private paint(node: Container, el: HirakuElement, _n?: Node) {
    if (el.type === "node") {
      paintNode(node, el, this.nodeCtx(el));
    } else if (el.type === "frame") {
      paintFrame(node, el, this.textRes());
    } else if (el.type === "attachment") {
      for (const ch of node.removeChildren()) ch.destroy({ children: true });
      node.alpha = el.opacity;
      if (el.kind === "image" && el.data) {
        this.paintImage(node, el);
      } else if (el.kind === "video" && parseYouTube(el.url)) {
        this.paintVideo(node, el);
        node.eventMode = "none";
      } else if (el.kind === "figure" && el.figure) {
        this.paintFigure(node, el);
        node.eventMode = "none";
      } else if (el.kind === "block" && el.block) {
        paintBlock(node, el, this.textRes());
        node.eventMode = "none";
      } else if (el.kind === "pdf" && el.data) {
        this.paintPdf(node, el);
        node.eventMode = "none";
      } else {
        const card = new Graphics().roundRect(el.x, el.y, el.w, el.h, 12).fill({ color: 0xF7F8FC }).stroke({ color: 0x9AA8C0, width: 1.5 });
        card.roundRect(el.x + 12, el.y + 12, 36, 36, 8).fill({ color: el.kind === "link" ? 0xDCE8FF : 0xE8E4F8 });
        node.addChild(card);
        const badge = new Text({ text: el.kind === "link" ? "↗" : "↧", style: { fontFamily: "Arial", fontSize: 22, fill: 0x2F4B8F } });
        badge.position.set(el.x + 21, el.y + 17); node.addChild(badge);
        const title = new Text({ text: el.title || (el.kind === "link" ? "Link" : "Arquivo anexado"), style: { fontFamily: "Arial", fontSize: 17, fontWeight: "bold", fill: 0x1B2233, wordWrap: true, wordWrapWidth: Math.max(80, el.w - 28) } });
        title.position.set(el.x + 14, el.y + 60); node.addChild(title);
        const detail = new Text({ text: el.url, style: { fontFamily: "Arial", fontSize: 12, fill: 0x52627A, wordWrap: true, wordWrapWidth: Math.max(80, el.w - 28) } });
        detail.position.set(el.x + 14, el.y + 88); node.addChild(detail);
        if ((el.kind === "link" && /^https?:\/\//i.test(el.url)) || (el.kind === "file" && el.data)) {
          node.eventMode = "static"; node.cursor = "pointer";
          node.removeAllListeners("pointertap");
          node.on("pointertap", () => {
            if (el.kind === "link") window.open(el.url, "_blank", "noopener,noreferrer");
            else if (el.data) { const a = document.createElement("a"); a.href = el.data; a.download = el.title || "anexo"; a.click(); }
          });
        } else { node.eventMode = "none"; }
      }
    } else if (el.type === "text") {
      for (const ch of node.removeChildren()) ch.destroy({ children: true });
      const lh = el.lineHeight ?? LINE_HEIGHT;
      const L = el.fontSize * lh;
      const t = new Text({
        text: el.text,
        style: {
          fontFamily: FONT_CSS[el.fontFamily] ?? FONT_CSS.sans, fontSize: el.fontSize, fill: el.color, align: el.align, lineHeight: L,
          fontWeight: el.bold ? "700" : "400", fontStyle: el.italic ? "italic" : "normal", letterSpacing: (el.letterSpacing ?? 0) * el.fontSize,
        },
      });
      t.resolution = this.textRes();
      // fundo (marca-texto), sublinhado e tachado: desenhados por linha, com a largura medida de cada uma
      const inner = new Container();
      if (el.bg || el.underline || el.strike) {
        const ws = measureLines(el.text, el.fontFamily, el.fontSize, el);
        const W = Math.max(0, ...ws);
        const deco = new Graphics();
        const th = Math.max(1, el.fontSize * 0.065);
        ws.forEach((w, i) => {
          if (!w) return;
          const x = el.align === "center" ? (W - w) / 2 : el.align === "right" ? W - w : 0;
          const top = i * L, pad = el.fontSize * 0.12;
          if (el.bg) deco.rect(x - pad, top, w + pad * 2, L).fill({ color: el.bg, alpha: 0.85 });
          const base = top + (L - el.fontSize) / 2;
          if (el.underline) deco.rect(x, base + el.fontSize * 0.98, w, th).fill({ color: el.color });
          if (el.strike) deco.rect(x, base + el.fontSize * 0.56, w, th).fill({ color: el.color });
        });
        if (el.bg) { inner.addChild(deco); inner.addChild(t); } else { inner.addChild(t); inner.addChild(deco); }
      } else inner.addChild(t);
      if (el.angle === 0) {
        inner.pivot.set(0, 0);
        inner.position.set(el.x, el.y);
      } else {
        inner.pivot.set(el.w / 2, el.h / 2);
        inner.position.set(el.x + el.w / 2, el.y + el.h / 2);
        inner.rotation = el.angle;
      }
      node.addChild(inner);
      node.alpha = el.opacity;
    } else if (isLinear(el)) {
      // linha/seta + rótulo opcional no meio (peso de aresta, condição de fluxograma)
      for (const ch of node.removeChildren()) ch.destroy({ children: true });
      const g = new Graphics();
      drawLinearElement(g, el);
      node.addChild(g);
      if (el.label) {
        const mid = pathMidpoint(linearPath(el));
        const t = new Text({ text: el.label, style: { fontFamily: "Inter, system-ui, sans-serif", fontSize: 15, fontWeight: "600", fill: el.stroke } });
        t.resolution = this.textRes();
        t.anchor.set(0.5);
        t.position.set(mid.x, mid.y);
        const pad = 4;
        const bg = new Graphics().roundRect(mid.x - t.width / 2 - pad, mid.y - t.height / 2 - pad / 2, t.width + pad * 2, t.height + pad, 6).fill({ color: 0xffffff, alpha: 0.92 }).stroke({ color: el.stroke, width: 1, alpha: 0.35 });
        node.addChild(bg, t);
      }
      node.alpha = 1;
    } else if (el.type === "stroke") {
      drawStrokeElement(node as InkNode, el);
    } else {
      const g = node as Graphics;
      g.clear();
      drawEl(g, el);
    }
  }

  /** Imagem anexada: com a textura já em cache desenha na hora; senão mostra um quadro "Carregando…"
   *  e troca pelo sprite quando a imagem terminar de decodificar (sem depender de novo repaint). */
  private imageKey = new WeakMap<Container, string>();

  private paintImage(node: Container, el: Extract<HirakuElement, { type: "attachment" }>) {
    const src = el.data as string;
    const put = (tex: Texture) => {
      const sprite = new Sprite(tex);
      sprite.position.set(el.x, el.y);
      sprite.width = el.w; sprite.height = el.h; // só depois de a textura ter tamanho real
      node.addChild(sprite);
    };
    this.imageKey.set(node, src);
    const hit = peekImageTexture(src);
    if (hit) { put(hit); return; }
    const hold = new Graphics().roundRect(el.x, el.y, el.w, el.h, 6).fill({ color: 0xEEF1F7 }).stroke({ color: 0xB4BED0, width: 1 });
    node.addChild(hold);
    void loadImageTexture(src).then((tex) => {
      this.dirty = true;
      // o nó pode ter sido destruído, repintado com outra imagem ou apagado enquanto carregava
      if (node.destroyed || this.imageKey.get(node) !== src) return;
      for (const ch of node.removeChildren()) ch.destroy({ children: true });
      if (tex) put(tex);
      else {
        const bad = new Graphics().roundRect(el.x, el.y, el.w, el.h, 6).fill({ color: 0xFBECEC }).stroke({ color: 0xD9A0A0, width: 1 });
        node.addChild(bad);
        const t = new Text({ text: "Imagem inválida", style: { fontFamily: "Arial", fontSize: 14, fill: 0x8A3B3B } });
        t.position.set(el.x + 10, el.y + 10); node.addChild(t);
      }
    });
  }

  private pdf: typeof import("./pdfDoc") | null = null;

  /** Repinta um anexo (ex.: virou a página do PDF) com a versão mais recente do elemento. */
  refreshAttachment(id: string) {
    const n = this.nodes.get(id);
    if (!n || n.g.destroyed) return;
    this.paint(n.g, n.view ?? n.el, n);
  }

  /**
   * PDF: carrossel (uma página por vez) ou rolagem (páginas empilhadas dentro do quadro, com máscara).
   * As páginas viram textura só quando aparecem; ao ficarem prontas o nó é repintado sozinho.
   */
  private paintPdf(node: Container, el: Extract<HirakuElement, { type: "attachment" }>) {
    const src = el.data as string;
    const count = Math.max(1, el.pages ?? 1);
    const ratio = el.ratio ?? 1.414;
    const view = useEmbedView.getState();
    node.addChild(new Graphics().roundRect(el.x, el.y, el.w, el.h, 6).fill({ color: 0xFFFFFF }).stroke({ color: 0xB4BED0, width: 1 }));

    const pdf = this.pdf;
    if (!pdf) { // módulo do pdf.js ainda não carregou: carrega e repinta
      void import("./pdfDoc").then((m) => { this.pdf = m; this.refreshAttachment(el.id); });
      this.note(node, el, "Abrindo PDF…");
      return;
    }
    const want = (p: number) => { // pede a página e repinta quando chegar
      if (pdf.peekPage(src, p) || pdf.pageFailed(src, p)) return;
      void pdf.loadPage(src, p).then(() => { this.refreshAttachment(el.id); });
    };
    const drawPage = (p: number, x: number, y: number, w: number, h: number, into: Container) => {
      const tex = pdf.peekPage(src, p);
      if (tex) {
        const f = fitContain(w, h, tex.width, tex.height);
        const sp = new Sprite(tex);
        sp.position.set(x + f.x, y + f.y);
        sp.width = f.w; sp.height = f.h; // textura já tem tamanho real
        into.addChild(sp);
      } else {
        const t = new Text({ text: pdf.pageFailed(src, p) ? "Página indisponível" : "Carregando página…", style: { fontFamily: "Arial", fontSize: 14, fill: 0x52627A } });
        t.position.set(x + (w - t.width) / 2, y + Math.min(h, 120) / 2);
        into.addChild(t);
      }
    };

    if (el.mode === "scroll") {
      const L = scrollLayout(el.w, ratio, count);
      const scroll = clampScroll(view.scroll[el.id] ?? 0, L.total, el.h);
      const clip = new Graphics().rect(el.x, el.y, el.w, el.h).fill({ color: 0xFFFFFF });
      const body = new Container();
      node.addChild(clip, body);
      body.mask = clip;
      for (const p of visiblePages(scroll, el.h, L.step, count)) {
        const y = el.y + (p - 1) * L.step - scroll;
        body.addChild(new Graphics().rect(el.x, y, el.w, L.slot).fill({ color: 0xFFFFFF }).stroke({ color: 0xDDE3EE, width: 1 }));
        drawPage(p, el.x, y, el.w, L.slot, body);
        want(p);
      }
      const maxS = L.total - el.h;
      if (maxS > 0) { // barra de rolagem
        const bh = Math.max(24, el.h * (el.h / L.total));
        const by = el.y + (scroll / maxS) * (el.h - bh);
        body.addChild(new Graphics().roundRect(el.x + el.w - 8, by, 4, bh, 2).fill({ color: 0x1B2233, alpha: 0.35 }));
      }
    } else {
      const page = clampPage(view.page[el.id] ?? 1, count);
      drawPage(page, el.x, el.y, el.w, el.h, node);
      want(page);
      if (page < count) want(page + 1); // adianta a vizinha para a virada ser instantânea
      if (page > 1) want(page - 1);
    }
  }

  /** Figura matemática: as mesmas primitivas das prévias SVG (core/figures.ts), desenhadas com Graphics + Text. */
  private paintFigure(node: Container, el: Extract<HirakuElement, { type: "attachment" }>) {
    const p = figurePrims(el.figure!, el.w, el.h);
    const g = new Graphics();
    g.position.set(el.x, el.y);
    node.addChild(g);
    for (const q of p.polys) g.poly(q.pts.flatMap((v) => [v.x, v.y]), true).fill({ color: q.fill, alpha: q.alpha });
    for (const l of p.lines) {
      const pts = l.closed ? [...l.pts, l.pts[0]] : l.pts;
      if (l.dash) {
        // tracejado manual (o Pixi não tem dash): segmentos de 3w com intervalo 2.5w
        const on = l.width * 3, off = l.width * 2.5;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          for (let t = 0; t < len; t += on + off) {
            const t2 = Math.min(len, t + on);
            g.moveTo(a.x + ((b.x - a.x) * t) / len, a.y + ((b.y - a.y) * t) / len).lineTo(a.x + ((b.x - a.x) * t2) / len, a.y + ((b.y - a.y) * t2) / len);
          }
        }
      } else {
        g.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      }
      g.stroke({ width: l.width, color: l.color, alpha: l.alpha ?? 1, cap: "round", join: "round" });
    }
    for (const a of p.arrows) g.poly(arrowHead(a.from, a.to, a.size).flatMap((v) => [v.x, v.y]), true).fill({ color: a.color });
    for (const d of p.dots) g.circle(d.x, d.y, d.r).fill({ color: d.color });
    const res = this.textRes();
    for (const t of p.texts) {
      const tx = new Text({ text: t.text, style: { fontFamily: "Inter, system-ui, sans-serif", fontSize: t.size, fill: t.color, fontWeight: t.bold ? "600" : "400" } });
      tx.resolution = res;
      tx.anchor.set(t.anchor === "start" ? 0 : t.anchor === "middle" ? 0.5 : 1, t.base === "top" ? 0 : t.base === "middle" ? 0.5 : 1);
      tx.position.set(el.x + t.x, el.y + t.y);
      node.addChild(tx);
    }
  }

  private note(node: Container, el: Extract<HirakuElement, { type: "attachment" }>, msg: string) {
    const t = new Text({ text: msg, style: { fontFamily: "Arial", fontSize: 14, fill: 0x52627A } });
    t.position.set(el.x + (el.w - t.width) / 2, el.y + el.h / 2 - t.height / 2);
    node.addChild(t);
  }

  /** Vídeo do YouTube parado: miniatura (quando carrega) + botão de play. O player real é um iframe na camada DOM. */
  private paintVideo(node: Container, el: Extract<HirakuElement, { type: "attachment" }>) {
    const yt = parseYouTube(el.url);
    if (!yt) return;
    const thumb = youtubeThumb(yt.id);
    this.imageKey.set(node, thumb);
    node.addChild(new Graphics().roundRect(el.x, el.y, el.w, el.h, 10).fill({ color: 0x0F1420 }));
    // miniatura entra logo acima do fundo (índice 1) e é cortada pelo contorno arredondado do cartão
    const putThumb = (tex: Texture) => {
      const k = Math.max(el.w / tex.width, el.h / tex.height); // cobrir o cartão, sem esticar
      const sp = new Sprite(tex);
      sp.scale.set(k);
      sp.position.set(el.x + (el.w - tex.width * k) / 2, el.y + (el.h - tex.height * k) / 2);
      const mask = new Graphics().roundRect(el.x, el.y, el.w, el.h, 10).fill({ color: 0xFFFFFF });
      node.addChildAt(mask, 1);
      node.addChildAt(sp, 2);
      sp.mask = mask;
    };
    const hit = peekImageTexture(thumb);
    if (hit) putThumb(hit);
    else void loadImageTexture(thumb).then((tex) => {
      this.dirty = true;
      if (!tex || node.destroyed || this.imageKey.get(node) !== thumb) return;
      putThumb(tex);
    });
    // faixa com o título + botão de play
    const barH = Math.min(30, el.h * 0.2);
    node.addChild(new Graphics().roundRect(el.x, el.y + el.h - barH, el.w, barH, 10).fill({ color: 0x000000, alpha: 0.55 }));
    const title = new Text({ text: el.title || "Vídeo do YouTube", style: { fontFamily: "Arial", fontSize: Math.max(10, Math.min(14, barH * 0.5)), fill: 0xFFFFFF } });
    title.position.set(el.x + 10, el.y + el.h - barH + (barH - title.height) / 2);
    node.addChild(title);
    const cx = el.x + el.w / 2, cy = el.y + el.h / 2, r = Math.max(16, Math.min(46, Math.min(el.w, el.h) * 0.13));
    node.addChild(new Graphics().circle(cx, cy, r).fill({ color: 0xE62117, alpha: 0.92 }));
    node.addChild(new Graphics().poly([cx - r * 0.28, cy - r * 0.42, cx - r * 0.28, cy + r * 0.42, cx + r * 0.5, cy]).fill({ color: 0xFFFFFF }));
  }

  // Texto é raster: ao dar zoom, rasteriza de novo em resolução maior (com atraso, para não travar o gesto).
  private textRes() {
    return Math.min(4, Math.max(1, (window.devicePixelRatio || 1) * this.cam.zoom));
  }

  private scheduleTextRes() {
    clearTimeout(this.resTimer);
    this.resTimer = setTimeout(() => {
      this.dirty = true;
      const r = this.textRes();
      for (const n of this.nodes.values()) {
        if (n.el.type === "node" || n.el.type === "frame" || (n.el.type === "attachment" && (n.el.kind === "figure" || n.el.kind === "block")) || (isLinear(n.el) && n.el.label)) {
          for (const c of n.g.children) if (c instanceof Text && Math.abs(c.resolution - r) / r > 0.12) c.resolution = r;
          continue;
        }
        const t = n.el.type === "text" ? (n.g.children[0]?.children.find((c) => c instanceof Text) as Text | undefined) : undefined;
        if (t && Math.abs(t.resolution - r) / r > 0.12) t.resolution = r;
      }
    }, 180);
  }

  /** Redesenha tudo que tem texto (as fontes embutidas terminaram de carregar). */
  /** Traços que usaram ponta/textura de imagem antes de ela carregar (0.20). */
  repaintPendingInk() {
    for (const n of this.nodes.values()) {
      if (n.g instanceof InkNode && n.g.pendingAsset) this.paint(n.g, n.el, n);
    }
    if (this.liveStyle && this.liveInk.pendingAsset && this.pendingLivePoints) this.liveDirty = true;
  }

  repaintText() {
    for (const n of this.nodes.values()) {
      const t = n.el.type;
      if (t === "text" || t === "node" || t === "frame" || t === "attachment" || ((t === "arrow" || t === "line") && n.el.label)) {
        n.view = undefined;
        this.paint(n.g, n.el, n);
      }
    }
  }

  /** Esconde um elemento enquanto ele é editado numa <textarea>. */
  setHidden(id: string | null) {
    if (this.hiddenId && this.hiddenId !== id) {
      const prev = this.nodes.get(this.hiddenId);
      if (prev) prev.g.visible = true;
    }
    this.hiddenId = id;
    if (id) {
      const n = this.nodes.get(id);
      if (n) n.g.visible = false;
    }
  }

  /** Renderiza se algo mudou (ou a cada 250 ms, para pegar texturas que terminaram de carregar sozinhas). */
  private frame() {
    const now = performance.now();
    // parado: um quadro por segundo de garantia (texturas que terminam de carregar sozinhas); antes eram 4 por segundo
    if (!this.dirty && now - this.lastRender < 1000) return;
    // limite de quadros (Desempenho): guarda o pedido para o próximo tique
    if (perf.fpsCap && now - this.lastRender < 1000 / perf.fpsCap - 2) return;
    if (this.frozen && (this.app.canvas.width !== this.freezeW || this.app.canvas.height !== this.freezeH)) this.unfreeze();
    this.dirty = false;
    this.lastRender = now;
    this.app.render();
  }

  /** O que está valendo agora (Configurações → Desempenho). */
  diagnostics(): { webgl: string; gpu: string; width: number; height: number; resolution: number; antialias: boolean; freeze: string } {
    const gl = (this.app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
    let gpu = "";
    try {
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      gpu = ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    } catch { /* sem a extensão */ }
    const cv = this.app.canvas as HTMLCanvasElement;
    return {
      webgl: gl ? (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext ? "WebGL 2" : "WebGL 1") : "—",
      gpu, width: cv.width, height: cv.height, resolution: this.app.renderer.resolution,
      antialias: !!gl?.getContextAttributes()?.antialias, freeze: document.documentElement.dataset.freeze ?? "—",
    };
  }

  /** Força um quadro já (exportações/miniaturas que leem o canvas). */
  requestRender() { this.dirty = true; }

  private freeze() {
    if (this.frozen || !this.ready) return;
    const r = this.app.renderer;
    const { width, height } = this.app.screen;
    const cv = this.app.canvas as HTMLCanvasElement;
    if (width < 1 || height < 1 || cv.width < 1) return;
    // fotografa tudo menos o que muda durante o traço: desenha o quadro normal NA TELA e copia os pixels dela para um
    // canvas 2D (cópia exata — renderizar numa textura à parte dava um antisserrilhado um pouco diferente e a página "piscava")
    const live = [this.live, this.liveInk, this.liveCopies, this.warpLayer, this.selLayer, this.overlay, this.laserLayer];
    const was = live.map((c) => c.visible);
    live.forEach((c) => (c.visible = false));
    let gpu = false;
    try {
      this.app.render();
      gpu = perf.gpuFreeze && this.copyScreenOnGpu(cv.width, cv.height);
      document.documentElement.dataset.freeze = gpu ? "gpu" : "cpu"; // diagnóstico: qual cópia está valendo
      if (gpu) return;
      if (!this.freezeCanvas) this.freezeCanvas = document.createElement("canvas");
      const fc = this.freezeCanvas;
      if (fc.width !== cv.width || fc.height !== cv.height) { fc.width = cv.width; fc.height = cv.height; }
      const ctx = fc.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, fc.width, fc.height);
      ctx.drawImage(cv, 0, 0);
    } finally {
      live.forEach((c, i) => (c.visible = was[i]));
      if (gpu) this.showFrozen(width, height, true);
    }
    if (gpu) return;
    const fc = this.freezeCanvas!;
    if (!this.freezeTex || this.freezeTex.source.pixelWidth !== fc.width || this.freezeTex.source.pixelHeight !== fc.height || this.freezeTex.source.resolution !== r.resolution) {
      this.freezeTex?.destroy(true);
      this.freezeTex = Texture.from({ resource: fc, resolution: r.resolution } as never);
    } else this.freezeTex.source.update();
    this.freezeSprite.texture = this.freezeTex;
    this.showFrozen(width, height, false);
  }

  /** Cópia da tela para uma textura SEM sair da placa de vídeo (0.34): `copyTexSubImage2D` do quadro que acabou de ser desenhado.
   *  A cópia antiga (drawImage para um canvas 2D + envio de volta) passava a tela inteira duas vezes pela memória a cada traço. */
  private freezeRT: RenderTexture | null = null;
  private copyScreenOnGpu(w: number, h: number): boolean {
    const r = this.app.renderer as unknown as { type: number; gl?: WebGL2RenderingContext; texture: { initSource(s: unknown): void; getGlSource(s: unknown): { texture: WebGLTexture } }; resetState(): void };
    const gl = r.gl;
    if (!gl || r.type !== RendererType.WEBGL || typeof gl.copyTexSubImage2D !== "function") return false;
    try {
      if (!this.freezeRT || this.freezeRT.source.pixelWidth !== w || this.freezeRT.source.pixelHeight !== h) {
        this.freezeRT?.destroy(true);
        this.freezeRT = RenderTexture.create({ width: w, height: h, resolution: 1, antialias: false });
        r.texture.initSource(this.freezeRT.source);
      }
      const tex = r.texture.getGlSource(this.freezeRT.source).texture;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // mesmo formato da tela (sem canal alfa quando o canvas é opaco): copyTexImage2D refaz a textura nesse formato
      const fmt = gl.getContextAttributes()?.alpha ? gl.RGBA : gl.RGB;
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, fmt, 0, 0, w, h, 0);
      r.resetState(); // o Pixi guarda o que acha que está ligado: refaz o cache depois de mexer direto no WebGL
      if (gl.getError() !== gl.NO_ERROR) { perf.gpuFreeze = false; return false; }
      this.freezeSprite.texture = this.freezeRT;
      return true;
    } catch {
      perf.gpuFreeze = false; // não funcionou neste aparelho: volta para a cópia pela memória
      try { r.resetState(); } catch { /* nada */ }
      return false;
    }
  }

  /** Mostra a foto da página e esconde o que ela substitui. `flip`: a textura copiada da tela vem de cabeça para baixo. */
  private showFrozen(width: number, height: number, flip: boolean) {
    const cv = this.app.canvas as HTMLCanvasElement;
    this.freezeW = cv.width; this.freezeH = cv.height;
    this.freezeSprite.setSize(width, height);
    this.freezeSprite.scale.y = flip ? -Math.abs(this.freezeSprite.scale.y) : Math.abs(this.freezeSprite.scale.y);
    this.freezeSprite.position.set(0, flip ? height : 0);
    this.freezeSprite.visible = true;
    const still = [this.sheetLayer, this.checker, this.paperLayer, this.layerRoot, this.algoLayer, this.rulerLayer].filter((c): c is Container => !!c);
    this.frozen = still.map((c) => ({ c, v: c.visible }));
    still.forEach((c) => (c.visible = false));
  }

  private unfreeze() {
    if (!this.frozen) return;
    for (const { c, v } of this.frozen) c.visible = v;
    this.frozen = null;
    this.freezeSprite.visible = false;
  }

  // ---------------- pré-visualização ao vivo ----------------
  // Refaz só o contorno do traço/forma EM ANDAMENTO (custo proporcional a ele, não à página).

  beginLive(style: InkStyle, layerId?: string, alphaLock = false) {
    const erase = !!style.dyn?.erase || alphaLock;
    this.liveInk.blendMode = alphaLock && !style.dyn?.erase ? CLIP_BLEND : "normal";
    if (alphaLock || style.dyn?.effect || needsBackBuffer(style.dyn?.blend)) this.needBackBuffer();
    if (erase) {
      // apagar ao vivo: o traço entra NA camada (isolada) para furar só o que está nela; sem página congelada
      const box = this.layerBox.get(layerId ?? "") ?? this.layerBox.values().next().value ?? null;
      if (box) {
        this.eraseLiveBox = box;
        this.isolate(box.root, true);
        this.liveInk.zIndex = 1e9;
        box.committed.addChild(this.liveInk);
      } else this.liveInk.visible = false; // sem camada para isolar: apagar direto na tela furaria o papel (borrão preto)
    } else this.freeze();
    this.live.clear();
    this.liveInk.setStroke([], style); // só aplica cor/opacidade/mistura
    this.liveStyle = style;
    this.pendingLivePoints = null;
    this.liveDirty = false;
  }

  updateLive(points: InkPoint[], predicted?: InkPoint[]) {
    if (!this.liveStyle) return;
    // Guarda os pontos mais recentes; o ticker renderiza no máximo uma vez por frame.
    this.pendingLivePoints = predicted?.length ? [...points, ...predicted] : points;
    this.liveDirty = true;
  }

  previewElement(el: ShapeElement | LinearElement | null) {
    this.live.clear();
    this.live.alpha = 1;
    this.live.blendMode = "normal";
    if (!el) return;
    if (isLinear(el)) drawLinearElement(this.live, el);
    else drawShapeElement(this.live, el);
  }

  endLive() {
    this.unfreeze();
    this.liveInk.visible = true;
    this.liveInk.blendMode = "normal";
    if (this.eraseLiveBox) {
      this.eraseLiveBox = null;
      this.world.addChild(this.liveInk);
    }
    this.live.clear();
    this.live.alpha = 1;
    this.live.blendMode = "normal";
    this.liveInk.setStroke([], { color: "#000000", width: 1, sens: 0, taper: 0, brush: "pen", opacity: 1 });
    if (this.copyFns.length) {
      for (const n of this.liveCopies.children) { (n as InkNode).setStroke([], { color: "#000000", width: 1, sens: 0, taper: 0, brush: "pen", opacity: 1 }); n.visible = false; }
      this.copyFns = [];
    }
    this.liveStyle = null;
    this.pendingLivePoints = null;
    this.liveDirty = false;
  }

  // ---------------- laser ----------------
  // Ponteiro: bolinha que segue o ponteiro (mesmo sem clicar) com rastro configurável (0 = só a bolinha), em espaço de TELA.
  // Caneta laser: traços no MUNDO (acompanham o conteúdo) que somem juntos depois de `hold` ms sem escrever.

  laserConfig(o: { color: string; trail: number; hold: number }) { this.laserOpt = o; }
  /** Ponteiro: posição atual (down = pressionado → bolinha mais forte). */
  laserPoint(x: number, y: number, down = true) {
    this.laserDown = down;
    this.laserCursor = { x, y };
    this.laserSeen = performance.now();
    if (this.laserOpt.trail > 0) this.laser.push({ x, y, t: this.laserSeen });
  }
  laserEnd() { this.laserDown = false; }
  /** Esconde o ponteiro (saiu do canvas / trocou de ferramenta). */
  laserHide() { this.laserCursor = null; this.laser = []; this.laserLayer.clear(); }

  laserPenStart(p: Pt) { this.penStrokes.push([p]); this.penLast = performance.now(); }
  laserPenMove(p: Pt) { const s = this.penStrokes[this.penStrokes.length - 1]; if (s) s.push(p); this.penLast = performance.now(); }
  laserPenEnd() { this.penLast = performance.now(); }
  private get laserActive() { return this.laser.length > 0 || !!this.laserCursor || this.penStrokes.length > 0; }

  private drawLaser() {
    const now = performance.now();
    const { color, trail, hold } = this.laserOpt;
    const g = this.laserLayer;
    g.clear();
    this.laserDirty = true;
    if (this.laserCursor && now - this.laserSeen >= 2500 && !this.laserDown) this.laserCursor = null;
    // rastro do ponteiro
    const life = Math.max(1, trail);
    this.laser = trail > 0 ? this.laser.filter((p) => now - p.t < life) : [];
    const pts = this.laser;
    for (let i = 1; i < pts.length; i++) {
      const a = 1 - (now - pts[i].t) / life;
      g.moveTo(pts[i - 1].x, pts[i - 1].y).lineTo(pts[i].x, pts[i].y).stroke({ width: 12 * a + 2, color, alpha: 0.22 * a, cap: "round" });
      g.moveTo(pts[i - 1].x, pts[i - 1].y).lineTo(pts[i].x, pts[i].y).stroke({ width: 4 * a + 1, color, alpha: 0.95 * a, cap: "round" });
    }
    // bolinha (some 2,5 s depois do último movimento do mouse parado)
    const c = this.laserCursor;
    if (c && now - this.laserSeen < 2500) {
      const r = this.laserDown ? 7.5 : 6;
      g.circle(c.x, c.y, r * 2.6).fill({ color, alpha: this.laserDown ? 0.22 : 0.14 });
      g.circle(c.x, c.y, r).fill({ color, alpha: 0.95 });
      g.circle(c.x - r * 0.3, c.y - r * 0.3, r * 0.35).fill({ color: 0xffffff, alpha: 0.55 });
    }
    // caneta laser (mundo → tela)
    if (this.penStrokes.length) {
      const idle = now - this.penLast;
      const writing = this.penStrokes.length && idle < 30;
      const alpha = writing || idle < hold ? 1 : Math.max(0, 1 - (idle - hold) / 600);
      if (alpha <= 0) this.penStrokes = [];
      const cam = this.cam;
      for (const s of this.penStrokes) {
        if (s.length < 1) continue;
        const sp = s.map((p) => ({ x: p.x * cam.zoom + cam.x, y: p.y * cam.zoom + cam.y }));
        const draw = (w: number, a: number) => {
          if (sp.length === 1) { g.circle(sp[0].x, sp[0].y, w / 2).fill({ color, alpha: a }); return; }
          g.moveTo(sp[0].x, sp[0].y);
          for (let i = 1; i < sp.length; i++) g.lineTo(sp[i].x, sp[i].y);
          g.stroke({ width: w, color, alpha: a, cap: "round", join: "round" });
        };
        draw(14, 0.18 * alpha);
        draw(4, 0.95 * alpha);
        draw(1.6, 0.8 * alpha * 0.7);
      }
    }
  }

  // ---------------- execução de algoritmo ----------------

  setAlgoOverlay(o: AlgoOverlay | null) {
    if (!this.ready) return;
    for (const ch of this.algoLayer.removeChildren()) ch.destroy({ children: true });
    if (!o) return;
    const g = new Graphics();
    this.algoLayer.addChild(g);
    for (const e of o.edges) {
      if (e.pts.length < 2) continue;
      g.moveTo(e.pts[0].x, e.pts[0].y);
      for (let i = 1; i < e.pts.length; i++) g.lineTo(e.pts[i].x, e.pts[i].y);
      g.stroke({ width: e.width, color: e.color, alpha: e.alpha, cap: "round", join: "round" });
    }
    for (const r of o.rings) {
      g.ellipse(r.cx, r.cy, r.rx, r.ry);
      if (r.fill) g.fill({ color: r.fill, alpha: 0.35 });
      g.ellipse(r.cx, r.cy, r.rx, r.ry).stroke({ width: r.width, color: r.color });
    }
    const res = this.textRes();
    for (const b of o.badges) {
      const t = new Text({ text: b.text, style: { fontFamily: "Inter, system-ui, sans-serif", fontSize: 13, fontWeight: "700", fill: 0xffffff } });
      t.resolution = res;
      t.anchor.set(0.5);
      t.position.set(b.x, b.y);
      const bg = new Graphics().roundRect(b.x - t.width / 2 - 6, b.y - t.height / 2 - 2, t.width + 12, t.height + 4, 9).fill({ color: b.color });
      this.algoLayer.addChild(bg, t);
    }
  }

  // ---------------- seleção (espaço de tela) ----------------

  setSelectionUI(ui: SelectionUI | null) {
    this.selUI = ui;
    this.drawSelection();
  }

  private w2s = (p: Pt): Pt => ({ x: p.x * this.cam.zoom + this.cam.x, y: p.y * this.cam.zoom + this.cam.y });
  private flat = (pts: Pt[]) => pts.flatMap((p) => [p.x, p.y]);

  private drawSelection() {
    const g = this.selLayer;
    g.clear();
    const ui = this.selUI;
    if (!ui) return;

    const dashed = (pts: Pt[], closed: boolean, width: number, color: string | number, alpha: number, on = 5, off = 4) => {
      const list = closed ? [...pts, pts[0]] : pts;
      for (let i = 0; i < list.length - 1; i++) {
        const a = list[i], b = list[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.5) continue;
        const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
        for (let d = 0; d < len; d += on + off) {
          const e = Math.min(len, d + on);
          g.moveTo(a.x + ux * d, a.y + uy * d).lineTo(a.x + ux * e, a.y + uy * e);
        }
      }
      g.stroke({ width, color, alpha });
    };

    if (ui.context && ui.context.length > 2) {
      const pts = ui.context.map(this.w2s);
      g.poly(this.flat(pts), true).fill({ color: this.look.sel, alpha: 0.025 });
      dashed(pts, true, 1.2, this.look.sel, 0.75, 6, 4);
    }

    const m = ui.marquee;
    if (m?.kind === "box") {
      const a = this.w2s(m.a), b = this.w2s(m.b);
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
      // da direita para a esquerda (pega o que a caixa toca): tracejado e verde, como no AutoCAD/Clip Studio
      const col = m.cross ? 0x1f9d6b : this.look.sel;
      g.rect(x0, y0, x1 - x0, y1 - y0).fill({ color: col, alpha: 0.08 });
      if (m.cross) dashed([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], true, 1.2, col, 0.9);
      else g.rect(x0, y0, x1 - x0, y1 - y0).stroke({ width: 1, color: col, alpha: 0.7 });
    } else if (m?.kind === "lasso" && m.pts.length > 1) {
      const pts = m.pts.map(this.w2s);
      g.poly(this.flat(pts), true).fill({ color: this.look.sel, alpha: 0.06 });
      g.poly(this.flat(pts), false).stroke({ width: 1.5, color: this.look.sel, alpha: 0.85, cap: "round", join: "round" });
    }

    for (const gd of ui.guides ?? []) {
      const a = this.w2s(gd.a), b = this.w2s(gd.b);
      if (gd.kind === "gap") {
        g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 1, color: this.look.guide, alpha: 0.9 });
        const nx = -(b.y - a.y), ny = b.x - a.x, l = Math.hypot(nx, ny) || 1;
        for (const p of [a, b]) g.moveTo(p.x + (nx / l) * 4, p.y + (ny / l) * 4).lineTo(p.x - (nx / l) * 4, p.y - (ny / l) * 4).stroke({ width: 1, color: this.look.guide, alpha: 0.9 });
      } else {
        dashed([a, b], false, 1, this.look.guide, 0.85, 3, 3);
      }
    }

    for (const o of ui.outlines) {
      g.poly(this.flat(o.map(this.w2s)), true).stroke({ width: 1, color: this.look.sel, alpha: 0.45 });
    }

    if (ui.bindHint && ui.bindHint.length > 2) {
      g.poly(this.flat(ui.bindHint.map(this.w2s)), true).stroke({ width: 3, color: this.look.sel, alpha: 0.5, join: "round" });
    }

    for (const c of ui.connectors ?? []) {
      g.circle(c.x, c.y, 9).fill({ color: this.look.sel, alpha: 0.14 });
      g.circle(c.x, c.y, 5.5).fill({ color: "#FFFFFF" }).stroke({ width: 2, color: this.look.sel });
    }

    if (ui.lineEdit) {
      const pts = ui.lineEdit.points.map(this.w2s);
      for (let i = 0; i < pts.length - 1; i++) {
        g.circle((pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2, 4.5)
          .fill({ color: "#FFFFFF", alpha: 0.9 })
          .stroke({ width: 1.2, color: this.look.sel, alpha: 0.8 });
      }
      for (const p of pts) g.rect(p.x - 5, p.y - 5, 10, 10).fill({ color: "#FFFFFF" }).stroke({ width: 1.5, color: this.look.sel });
    }

    if (ui.frame) {
      const corners = frameCornersScreen(ui.frame, this.cam);
      g.poly(this.flat(corners), true).stroke({ width: 1.5, color: this.look.sel, alpha: 0.9 });
      const hs = handlePositions(ui.frame, this.cam);
      const rot = hs.find((h) => h.id === "rot")!;
      const top = hs.find((h) => h.id === "n")!;
      g.moveTo(top.x, top.y).lineTo(rot.x, rot.y).stroke({ width: 1.5, color: this.look.sel, alpha: 0.9 });
      for (const h of hs) {
        if (h.id === "rot") g.circle(h.x, h.y, 6.5);
        else g.rect(h.x - 5, h.y - 5, 10, 10);
        g.fill({ color: "#FFFFFF" }).stroke({ width: 1.5, color: this.look.sel });
      }
    }
  }

  // ---------------- borracha ----------------

  /** Marca elementos que serão apagados (pré-visualização enquanto arrasta). */
  setGhosts(ids: Set<string>) {
    // Ao sair do "fantasma" volta à opacidade REAL do elemento (marca-texto, por exemplo, não é 1).
    for (const id of this.ghosts) {
      const el = this.nodes.get(id)?.el;
      // Traço: a opacidade vive no filtro de grupo do próprio nó, então o alpha do contêiner volta a 1.
      if (!ids.has(id)) this.setAlpha(id, el && el.type !== "stroke" ? el.opacity : 1);
    }
    for (const id of ids) this.setAlpha(id, 0.18);
    this.ghosts = new Set(ids);
  }

  private setAlpha(id: string, a: number) {
    const n = this.nodes.get(id);
    if (n) n.g.alpha = a;
  }

  /** Anel da borracha em coordenadas de TELA. */
  drawEraserCursor(sx: number, sy: number, radius: number) {
    this.overlay
      .clear()
      .circle(sx, sy, radius)
      .fill({ color: "#FFFFFF", alpha: 0.28 })
      .circle(sx, sy, radius)
      .stroke({ width: 1.5, color: LINE, alpha: 0.65 });
  }

  /** Cores de seleção/guias e da mesa (Aparência). */
  setLook(look: { sel: string; guide: string; desk: string | null }) {
    const changed = look.desk !== this.look.desk;
    this.look = { ...look };
    if (changed && this.ready) this.applySheet();
  }

  /**
   * Cursor do pincel: o contorno REAL da ponta (forma, imagem, proporção e ângulo; 0.30) do tamanho do traço na tela,
   * em duas cores (escura + clara) para aparecer em qualquer fundo. Ponta pequena demais vira uma mira.
   */
  drawBrushCursor(sx: number, sy: number, radius: number, color: string, outline?: TipOutline | null, eraser = false) {
    const r = Math.max(1.5, radius);
    const g = this.overlay.clear();
    const dark = eraser ? LINE : color;
    if (r < 3) {
      // mira: a ponta some sob a caneta
      for (const [w, c, a] of [[3, "#FFFFFF", 0.7], [1, dark, 0.95]] as const) {
        g.moveTo(sx - 7, sy).lineTo(sx - 3, sy).moveTo(sx + 3, sy).lineTo(sx + 7, sy)
          .moveTo(sx, sy - 7).lineTo(sx, sy - 3).moveTo(sx, sy + 3).lineTo(sx, sy + 7).stroke({ width: w, color: c, alpha: a });
      }
      g.circle(sx, sy, r).stroke({ width: 1, color: dark, alpha: 0.9 });
      return;
    }
    if (eraser) g.circle(sx, sy, r).fill({ color: "#FFFFFF", alpha: 0.18 });
    if (!outline) {
      g.circle(sx, sy, r).stroke({ width: 1, color: dark, alpha: 0.9 }).circle(sx, sy, r + 1).stroke({ width: 1, color: "#FFFFFF", alpha: 0.6 });
      return;
    }
    const cos = Math.cos(outline.angle), sin = Math.sin(outline.angle);
    const kx = 2 * r * (outline.flipX ? -1 : 1), ky = 2 * r * outline.roundness * (outline.flipY ? -1 : 1);
    const tf = (x: number, y: number): [number, number] => { const px = x * kx, py = y * ky; return [sx + px * cos - py * sin, sy + px * sin + py * cos]; };
    const path = () => {
      const s = outline.seg;
      if (!s) {
        // elipse (ponta redonda achatada)
        for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; const [x, y] = tf(Math.cos(a) * 0.5, Math.sin(a) * 0.5); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
        return;
      }
      for (let i = 0; i < s.length; i += 4) { const [x0, y0] = tf(s[i], s[i + 1]); const [x1, y1] = tf(s[i + 2], s[i + 3]); g.moveTo(x0, y0).lineTo(x1, y1); }
    };
    path(); g.stroke({ width: 2.5, color: "#FFFFFF", alpha: 0.55 });
    path(); g.stroke({ width: 1, color: dark, alpha: 0.95 });
    g.circle(sx, sy, 0.8).fill({ color: dark, alpha: 0.8 });
  }

  hideEraserCursor() {
    this.overlay.clear();
  }

  private picks: { x: number; y: number; cb: (c: number) => void }[] = [];
  /** Cor do que está pintado no ponto (px de TELA), entregue depois do próximo quadro (0xRRGGBB, média 3×3). */
  samplePaper(sx: number, sy: number, cb: (c: number) => void) {
    if (this.picks.length < 64) this.picks.push({ x: sx, y: sy, cb });
  }
  private flushPicks() {
    const list = this.picks.splice(0);
    const gl = (this.app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
    // só lê a tela de verdade (se outro alvo ficou preso, desiste em vez de atrapalhar o estado do Pixi)
    if (!gl || gl.getParameter(gl.FRAMEBUFFER_BINDING) !== null) return;
    const res = this.app.renderer.resolution, H = gl.drawingBufferHeight, W = gl.drawingBufferWidth;
    const buf = new Uint8Array(36);
    for (const p of list) {
      const x = Math.round(p.x * res) - 1, y = H - Math.round(p.y * res) - 2;
      if (x < 0 || y < 0 || x + 3 > W || y + 3 > H) continue;
      gl.readPixels(x, y, 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < 36; i += 4) { r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; }
      p.cb((Math.round(r / 9) << 16) | (Math.round(g / 9) << 8) | Math.round(b / 9));
    }
  }

  /**
   * Foto do que está desenhado (página inteira ou uma camada), na região `b` do mundo, até `max` px no lado maior.
   * É o MESMO desenho da tela (carimbos, texturas, desfoque…), ao contrário das miniaturas em SVG (linha central).
   */
  snapshot(b: { x: number; y: number; w: number; h: number }, max: number, layerId?: string, fixed = false): Snapshot | null {
    if (!this.ready || b.w <= 0 || b.h <= 0) return null;
    const target = layerId ? this.layerBox.get(layerId)?.root : this.layerRoot;
    if (!target) return null;
    const mask = target.mask;
    try {
      target.mask = null; // o recorte da folha usa coordenadas da tela; na foto não faz falta
      // a tinta pode passar das caixas dos elementos (pincel macio, spray): a foto cobre o que está desenhado de fato
      let { x, y, w, h } = b;
      if (!fixed) {
        const lb = target.getLocalBounds();
        if (lb.width > 0 && lb.height > 0) {
          const x1 = Math.max(x + w, lb.x + lb.width), y1 = Math.max(y + h, lb.y + lb.height);
          x = Math.min(x, lb.x); y = Math.min(y, lb.y); w = x1 - x; h = y1 - y;
        }
      }
      const res = Math.max(0.02, Math.min(2, max / Math.max(w, h)));
      const c = this.app.renderer.extract.canvas({ target, frame: new Rectangle(x, y, w, h), resolution: res }) as HTMLCanvasElement;
      return { url: c.toDataURL("image/png"), x, y, w, h };
    } catch {
      return null;
    } finally {
      target.mask = mask;
    }
  }

  destroy() {
    if (!this.ready) return;
    setActiveRenderer(null, this);
    setInkRenderer(null);
    this.ready = false;
    this.offPerf?.();
    this.freezeRT?.destroy(true);
    clearTimeout(this.resTimer);
    this.app.destroy(false, { children: true });
    clearImageTextures();
    this.pdf?.clearPdf();
  }
}

let checkerTex: Texture | null = null;
/** Textura 16×16 do xadrez de transparência (quadrados de 8 px). */
function checkerTexture(): Texture {
  if (checkerTex) return checkerTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 16;
  const x = cv.getContext("2d")!;
  x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, 16, 16);
  x.fillStyle = "#CCCCCC"; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8);
  checkerTex = Texture.from(cv);
  return checkerTex;
}
