// Desenho do traço de tinta no Pixi. A malha vem de core/strokeMesh.ts (pura); aqui só se pinta.
// O MESMO código desenha o traço ao vivo e o gravado → nada "salta" ao soltar a caneta.
//
// Cada traço é um Container com UM Mesh de triângulos (sem triangulação de polígono, sem earcut).
//  • Traço opaco e normal: o Mesh é pintado direto (o caminho rápido, o das canetas).
//  • Traço translúcido ou com mistura (marca-texto): o Mesh vira MÁSCARA de stencil de um retângulo da cor
//    do traço. Resultado: a opacidade/mistura vale para o traço INTEIRO (a união dos triângulos), então
//    cruzar o próprio traço não escurece nem forma manchas, e o multiply funciona (filtros perdem a cor
//    com multiply no Pixi, e sem MSAA ficam serrilhados).
import { AlphaFilter, Container, Graphics, Mesh, MeshGeometry, Particle, ParticleContainer, Rectangle, Texture, TilingSprite } from "pixi.js";
import { assetTexture } from "./assetTextures";
import { EffectFilter } from "./effectFilter";
import { hexToHsv, hsvToRgb } from "../core/color";
import { InkStyle, StrokeMesh, buildStrokeMesh, dynOf, styleOf } from "../core/ink";
import { buildStrokeDabs, usesDabs } from "../core/strokeMesh";
import { DEFAULT_TIP, TipShape } from "../core/engine";
import { TIP_PX, tipCanvas } from "./tipShapes";

/** Textura de um carimbo com a forma e a dureza dadas (ver render/tipShapes.ts). Lado de TIP_PX. */
const tipCache = new Map<string, Texture>();
function tipTexture(shape: TipShape | undefined, hardness: number): Texture {
  const c = tipCanvas(shape, hardness);
  const key = `${shape ?? "round"}|${c.width}|${Math.round(hardness * 10)}`;
  let t = tipCache.get(key);
  if (!t) { t = Texture.from(c); tipCache.set(key, t); }
  return t;
}
import { InkPoint, StrokeElement } from "../core/model";

export type { InkStyle };

/** Desenhar à parte (textura de papel que apaga tinta só do próprio traço). Um filtro serve para todos. */
const ISOLATE = new AlphaFilter({ alpha: 1 });

export class InkNode extends Container {
  private geo = new MeshGeometry({
    positions: new Float32Array(6),
    uvs: new Float32Array(6),
    indices: new Uint32Array(3),
  });
  private mesh = new Mesh({ geometry: this.geo, texture: Texture.WHITE });
  private fill = new Graphics();
  private masked = false;
  /** Carimbos (motor de carimbos): criados sob demanda; partículas são reaproveitadas entre quadros. */
  private dabs: ParticleContainer | null = null;
  /** Textura de papel (0.20): máscara de alfa ladrilhada sobre os carimbos. */
  private tex: TilingSprite | null = null;
  /** Filtro do desfocar/esfumar (só traços de efeito). */
  private effect: EffectFilter | null = null;
  /** Opacidade do traço INTEIRO (pincéis com dinâmicas, 0.30): os carimbos acumulam até o fluxo, o traço não passa disto. */
  private ceiling: AlphaFilter | null = null;
  /** O traço usou uma imagem/textura que ainda carregava: o renderer redesenha quando chegar. */
  pendingAsset = false;

  constructor() {
    super();
    this.geo.batchMode = "no-batch";
    this.addChild(this.mesh, this.fill);
    this.fill.visible = false;
    this.mesh.visible = false;
  }

  /** Desenha como carimbos (cada um uma partícula com a textura da dureza, escala, giro e alfa). */
  private setDabs(points: InkPoint[], st: InkStyle) {
    this.mesh.visible = false;
    this.fill.visible = false;
    this.mask = null;
    if (!this.dabs) {
      this.dabs = new ParticleContainer({ dynamicProperties: { position: true, vertex: true, rotation: true, color: true, uvs: false } });
      this.addChild(this.dabs);
    }
    const pc = this.dabs;
    pc.visible = true;
    const dyn = dynOf(st);
    this.pendingAsset = false;
    const img = dyn.tip?.image ? assetTexture(dyn.tip.image, "tip") : null;
    if (dyn.tip?.image && !img) this.pendingAsset = true;
    const tex = img ?? tipTexture(dyn.tip?.shape, dyn.tip?.hardness ?? DEFAULT_TIP.hardness);
    // ponta de imagem: o lado MAIOR da imagem vale o diâmetro
    const tw = img ? Math.max(img.width, img.height) : TIP_PX;
    const list = buildStrokeDabs(points, st);
    // O ParticleContainer desenha TODAS as partículas com UMA textura (`pc.texture`), e o Pixi só a define uma vez
    // (a da primeira partícula). Sem trocar aqui, o traço ao vivo (um InkNode reaproveitado) ficava preso à ponta do
    // primeiro pincel usado na sessão, ou à ponta redonda se a imagem ainda carregava: ao vivo saía uma linha lisa
    // e só ao soltar aparecia a forma/textura real do pincel.
    if (pc.texture !== tex) pc.texture = tex;
    const kids = pc.particleChildren as Particle[];
    const round = dyn.tip?.roundness ?? 1;
    const fx = dyn.effect;
    const fxFlow = Math.max(0.05, dyn.tip?.flow ?? 1);
    // teto de opacidade do traço (como no Photoshop): só nos pincéis novos, para traços antigos saírem iguais
    const ceil = !!dyn.dynamics && !fx && !dyn.erase && dyn.blend === "normal";
    const jitter = !fx && list.length && list[0].dh !== undefined;
    const hsv = jitter ? hexToHsv(st.color) : null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      let p = kids[i];
      if (!p || p.texture !== tex) { p = new Particle({ texture: tex, anchorX: 0.5, anchorY: 0.5 }); kids[i] = p; }
      const s = (2 * d.r) / tw;
      p.x = d.x; p.y = d.y; p.scaleX = d.fx ? -s : s; p.scaleY = s * (d.ro ?? round) * (d.fy ? -1 : 1); p.rotation = d.rot;
      // efeito: a partícula é só a FORMA do pincel (alfa pleno); a força vai no filtro
      p.tint = fx === "smudge" ? dirColor(list, i) : fx ? 0xffffff : hsv ? jitterColor(hsv, d.dh ?? 0, d.ds ?? 0, d.dv ?? 0) : st.color; p.alpha = Math.max(0, Math.min(1, fx ? d.a / fxFlow : ceil ? d.a : d.a * st.opacity));
      if (d.x - d.r < x0) x0 = d.x - d.r;
      if (d.y - d.r < y0) y0 = d.y - d.r;
      if (d.x + d.r > x1) x1 = d.x + d.r;
      if (d.y + d.r > y1) y1 = d.y + d.r;
    }
    kids.length = list.length;
    pc.blendMode = dyn.erase ? "erase" : fx || dyn.blend === "normal" ? "inherit" : dyn.blend;
    if (list.length) pc.boundsArea = new Rectangle(x0, y0, x1 - x0, y1 - y0);
    pc.update();
    const textured = this.applyTexture(dyn.texture, list.length ? { x0, y0, x1, y1 } : null, !!dyn.erase || !!fx);
    if (ceil && list.length && (st.opacity < 0.999 || textured)) {
      this.ceiling ??= new AlphaFilter({ alpha: 1 });
      this.ceiling.alpha = Math.max(0, Math.min(1, st.opacity));
      this.filters = [this.ceiling];
    } else this.filters = textured ? [ISOLATE] : null;
    if (fx && list.length) {
      // desfocar/esfumar: os carimbos são só a máscara; o filtro troca o que está embaixo (ver render/effectFilter.ts)
      this.effect ??= new EffectFilter(this);
      this.effect.mode = fx;
      this.effect.radiusWorld = Math.max(0.5, st.width * (fx === "smudge" ? 0.5 : 0.15));
      this.effect.strength = Math.max(0, Math.min(1, st.opacity));
      this.filters = [this.effect];
    }
  }

  /** Textura de papel: TilingSprite em coordenadas do MUNDO (o grão não "anda" com o traço) que APAGA tinta onde o papel
   *  é claro. O traço é desenhado à parte (filtro) para o "apagar" não furar o que está embaixo dele. */
  private applyTexture(t: { id: string; scale: number; density: number; rotation?: number; invert?: boolean } | undefined, b: { x0: number; y0: number; x1: number; y1: number } | null, erase: boolean): boolean {
    const tx = t && b && !erase ? assetTexture(t.id, "texture", !!t.invert) : null;
    if (t && b && !erase && !tx) this.pendingAsset = true;
    if (!tx || !b) {
      if (this.tex) this.tex.visible = false;
      return false;
    }
    if (!this.tex) { this.tex = new TilingSprite({ texture: tx, width: 1, height: 1 }); this.tex.blendMode = "erase"; this.addChild(this.tex); }
    const ts = this.tex;
    if (ts.texture !== tx) ts.texture = tx;
    ts.visible = true;
    ts.position.set(b.x0, b.y0);
    ts.width = Math.max(1, b.x1 - b.x0); ts.height = Math.max(1, b.y1 - b.y0);
    ts.tileScale.set(t!.scale);
    ts.tileRotation = ((t!.rotation ?? 0) * Math.PI) / 180;
    ts.tilePosition.set(-b.x0 / 1, -b.y0 / 1);
    ts.alpha = Math.max(0, Math.min(1, t!.density));
    return true;
  }

  /** Recalcula a malha. Custo linear nos pontos do traço (não da página). */
  setStroke(points: InkPoint[], st: InkStyle) {
    if (usesDabs(st)) { this.setDabs(points, st); return; }
    if (this.dabs) { this.dabs.visible = false; this.dabs.particleChildren.length = 0; this.dabs.update(); }
    if (this.tex) this.tex.visible = false;
    if (this.filters) this.filters = null;
    const m: StrokeMesh | null = buildStrokeMesh(points, st);
    const dy = dynOf(st);
    const blend = dy.erase ? "erase" : dy.blend;
    this.masked = !dy.erase && (st.opacity < 0.999 || blend !== "normal");
    this.mesh.blendMode = dy.erase ? "erase" : "inherit"; // "inherit": vale o modo do contêiner (recorte, máscara, travar transparência)
    this.mesh.alpha = dy.erase ? st.opacity : 1;
    this.mesh.tint = st.color;

    if (!m || m.indices.length < 3) {
      this.mesh.visible = false;
      this.fill.visible = false;
      this.mask = null;
      return;
    }
    this.geo.uvs = new Float32Array(m.positions.length); // textura branca: o uv não importa
    this.geo.positions = m.positions;
    this.geo.indices = m.indices;
    this.mesh.position.set(m.ox, m.oy);
    this.mesh.visible = true;

    if (this.masked) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const p = m.positions;
      for (let i = 0; i < p.length; i += 2) {
        if (p[i] < x0) x0 = p[i];
        if (p[i] > x1) x1 = p[i];
        if (p[i + 1] < y0) y0 = p[i + 1];
        if (p[i + 1] > y1) y1 = p[i + 1];
      }
      this.fill.clear().rect(x0 + m.ox - 1, y0 + m.oy - 1, x1 - x0 + 2, y1 - y0 + 2).fill({ color: st.color });
      this.fill.alpha = st.opacity;
      this.fill.blendMode = blend === "normal" ? "inherit" : blend;
      this.fill.visible = true;
      this.mask = this.mesh; // o próprio Mesh recorta o retângulo (e não é pintado)
    } else {
      this.fill.visible = false;
      this.mask = null;
    }
  }

  /** Alpha de "fantasma" (borracha): multiplica o do traço sem perder a opacidade real. */
  setGhost(alpha: number | null) {
    this.alpha = alpha ?? 1;
  }
}

export function drawStrokeElement(node: InkNode, el: StrokeElement) {
  node.setStroke(el.points, styleOf(el));
}

/** Esfumar: direção do traço no carimbo `i`, guardada na cor (r, g = 0.5 + 0.5·dx, 0.5 + 0.5·dy) para o filtro ler. */
function dirColor(list: { x: number; y: number }[], i: number): number {
  const a = list[Math.max(0, i - 2)], b = list[Math.min(list.length - 1, i + 2)];
  const dx = b.x - a.x, dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  const ux = l > 1e-6 ? dx / l : 0, uy = l > 1e-6 ? dy / l : 0;
  const r = Math.round((0.5 + 0.5 * ux) * 255), g = Math.round((0.5 + 0.5 * uy) * 255);
  return (r << 16) | (g << 8) | 128;
}

/** Cor com variação de matiz/saturação/brilho (pincéis com "mudar cor" do Clip Studio). */
function jitterColor(hsv: { h: number; s: number; v: number }, dh: number, ds: number, dv: number): number {
  const h = (((hsv.h + dh * 180) % 360) + 360) % 360;
  const c = hsvToRgb({ h, s: Math.max(0, Math.min(1, hsv.s + ds)), v: Math.max(0, Math.min(1, hsv.v + dv)) });
  return (Math.round(c.r) << 16) | (Math.round(c.g) << 8) | Math.round(c.b);
}
