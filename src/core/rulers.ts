// Réguas (0.22, como no Clip Studio): linear, paralela, radial (linhas de foco), concêntrica, simetria e perspectiva
// de 1/2/3 pontos. Ficam na página (`Page.rulers`, desfazível) e só guiam a caneta: o traço é projetado na régua
// enquanto se desenha, e a simetria grava cópias espelhadas/giradas. Puro: sem Pixi, sem React.
import type { InkPoint } from "./model";

export type RulerKind = "line" | "parallel" | "radial" | "concentric" | "symmetry" | "perspective";
export interface Pt { x: number; y: number }
export interface Ruler {
  id: string;
  kind: RulerKind;
  /** line/parallel: ponta A; radial/concentric/symmetry: centro; perspective: 1º ponto de fuga. */
  a: Pt;
  /** line/parallel: ponta B (direção); symmetry: define o eixo; perspective: 2º ponto de fuga (2/3 pontos). */
  b: Pt;
  /** perspective: 3º ponto de fuga (3 pontos). */
  c?: Pt;
  /** perspective: 1, 2 ou 3 pontos de fuga. */
  points?: 1 | 2 | 3;
  /** symmetry: nº de linhas (2 = espelho simples; 3..12 = caleidoscópio). */
  count?: number;
  /** symmetry com count > 2: também espelha (como "simetria de linha" do CSP). */
  mirror?: boolean;
  /** Mostrar a régua. */
  visible?: boolean;
  /** Encaixar o traço nesta régua. */
  snap?: boolean;
}

export const RULER_KINDS: { id: RulerKind; label: string; hint: string }[] = [
  { id: "line", label: "Linear", hint: "Linha reta: o traço que começa perto dela gruda nela" },
  { id: "parallel", label: "Paralela", hint: "Todo traço sai reto, paralelo à régua" },
  { id: "radial", label: "Radial", hint: "Linhas de foco: todo traço aponta para o centro" },
  { id: "concentric", label: "Concêntrica", hint: "Círculos em volta do centro" },
  { id: "symmetry", label: "Simetria", hint: "Desenha os dois lados (ou várias fatias) ao mesmo tempo" },
  { id: "perspective", label: "Perspectiva", hint: "Linhas para os pontos de fuga (1, 2 ou 3 pontos) e verticais" },
];

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const pt = (v: unknown, d: Pt): Pt => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { x: num(o.x, d.x), y: num(o.y, d.y) };
};
export function cleanRulers(raw: unknown): Ruler[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Ruler[] = [];
  for (const r of raw.slice(0, 40)) {
    if (!r || typeof r !== "object") continue;
    const kind = RULER_KINDS.some((k) => k.id === r.kind) ? (r.kind as RulerKind) : null;
    if (!kind || typeof r.id !== "string") continue;
    const a = pt(r.a, { x: 0, y: 0 }), b = pt(r.b, { x: a.x + 100, y: a.y });
    out.push({
      id: r.id.slice(0, 40), kind, a, b,
      ...(r.c ? { c: pt(r.c, { x: a.x, y: a.y + 400 }) } : {}),
      ...(kind === "perspective" ? { points: ([1, 2, 3].includes(r.points) ? r.points : 2) as 1 | 2 | 3 } : {}),
      ...(kind === "symmetry" ? { count: Math.max(2, Math.min(12, Math.round(num(r.count, 2)))), mirror: r.mirror !== false } : {}),
      visible: r.visible !== false, snap: r.snap !== false,
    });
  }
  return out.length ? out : undefined;
}

// ---------------- geometria ----------------

const sub = (p: Pt, q: Pt): Pt => ({ x: p.x - q.x, y: p.y - q.y });
const len = (v: Pt) => Math.hypot(v.x, v.y);
const unit = (v: Pt): Pt => { const l = len(v) || 1; return { x: v.x / l, y: v.y / l }; };

/** Projeta p na reta que passa por o com direção d (unitária). */
export function projectOnLine(p: Pt, o: Pt, d: Pt): Pt {
  const t = (p.x - o.x) * d.x + (p.y - o.y) * d.y;
  return { x: o.x + d.x * t, y: o.y + d.y * t };
}
/** Distância de p à reta a–b (infinita). */
export function distToLine(p: Pt, a: Pt, b: Pt): number {
  const d = unit(sub(b, a));
  const q = projectOnLine(p, a, d);
  return len(sub(p, q));
}

/** Direções candidatas de uma perspectiva a partir de um ponto (para cada ponto de fuga + vertical/horizontal). */
function perspectiveDirs(r: Ruler, from: Pt): Pt[] {
  const vps = [r.a, ...(r.points !== 1 ? [r.b] : []), ...(r.points === 3 && r.c ? [r.c] : [])];
  const dirs = vps.map((v) => unit(sub(v, from))).filter((d) => Number.isFinite(d.x));
  if (r.points !== 3) dirs.push({ x: 0, y: 1 }); // verticais (1 e 2 pontos)
  if (r.points === 1) dirs.push({ x: 1, y: 0 }); // horizontais (1 ponto)
  return dirs;
}

// ---------------- guia de um traço ----------------

/**
 * Guia de um traço: decide UMA vez (no começo) como o traço é preso e depois só projeta cada ponto.
 * `tol` = distância (mundo) em que a régua linear "pega" o traço; `decide` = quanto andar antes de escolher a direção.
 */
export interface StrokeGuide {
  /** Ponto já preso à régua. */
  apply(p: InkPoint): InkPoint;
  /** Transformações das cópias de simetria (a 1ª é a identidade, não incluída). */
  copies: ((p: InkPoint) => InkPoint)[];
  /** Alguma régua prende o traço? */
  constrained: boolean;
}

export function beginGuide(rulers: Ruler[] | undefined, start: Pt, tol: number, decide: number): StrokeGuide {
  const active = (rulers ?? []).filter((r) => r.visible !== false && r.snap !== false);
  const sym = active.find((r) => r.kind === "symmetry");
  const copies = sym ? symmetryTransforms(sym) : [];
  // régua linear perto do começo vence; senão a primeira régua "de campo" (paralela, radial, concêntrica, perspectiva)
  const near = active.filter((r) => r.kind === "line" && distToLine(start, r.a, r.b) <= tol)
    .sort((r1, r2) => distToLine(start, r1.a, r1.b) - distToLine(start, r2.a, r2.b))[0];
  const field = near ?? active.find((r) => r.kind === "parallel" || r.kind === "radial" || r.kind === "concentric" || r.kind === "perspective");
  if (!field) return { apply: (p) => p, copies, constrained: false };

  const keep = (p: InkPoint, q: Pt): InkPoint => ({ ...p, x: q.x, y: q.y });
  switch (field.kind) {
    case "line": {
      const d = unit(sub(field.b, field.a));
      return { apply: (p) => keep(p, projectOnLine(p, field.a, d)), copies, constrained: true };
    }
    case "parallel": {
      const d = unit(sub(field.b, field.a));
      return { apply: (p) => keep(p, projectOnLine(p, start, d)), copies, constrained: true };
    }
    case "radial": {
      const d = unit(sub(start, field.a));
      return { apply: (p) => keep(p, projectOnLine(p, start, d)), copies, constrained: true };
    }
    case "concentric": {
      const r0 = len(sub(start, field.a)) || 1;
      return { apply: (p) => { const v = unit(sub(p, field.a)); return keep(p, { x: field.a.x + v.x * r0, y: field.a.y + v.y * r0 }); }, copies, constrained: true };
    }
    case "perspective": {
      // a direção é escolhida depois de andar `decide`: a candidata mais alinhada com o movimento
      let dir: Pt | null = null;
      const cands = perspectiveDirs(field, start);
      return {
        apply: (p) => {
          if (!dir) {
            const m = sub(p, start);
            if (len(m) < decide) return keep(p, start);
            const mu = unit(m);
            dir = cands.reduce((best, d) => (Math.abs(d.x * mu.x + d.y * mu.y) > Math.abs(best.x * mu.x + best.y * mu.y) ? d : best), cands[0]);
          }
          return keep(p, projectOnLine(p, start, dir));
        },
        copies, constrained: true,
      };
    }
    default:
      return { apply: (p) => p, copies, constrained: false };
  }
}

/** Cópias da simetria: giros de 360/n em volta do centro e, com espelho, os reflexos no eixo (centro → b). */
export function symmetryTransforms(r: Ruler): ((p: InkPoint) => InkPoint)[] {
  const n = Math.max(2, Math.min(12, r.count ?? 2));
  const c = r.a;
  const axis = Math.atan2(r.b.y - r.a.y, r.b.x - r.a.x);
  const rot = (k: number) => (p: InkPoint): InkPoint => {
    const a = (2 * Math.PI * k) / n, cs = Math.cos(a), sn = Math.sin(a);
    const x = p.x - c.x, y = p.y - c.y;
    return { ...p, x: c.x + x * cs - y * sn, y: c.y + x * sn + y * cs };
  };
  const refl = (p: InkPoint): InkPoint => {
    // reflexo na reta pelo centro com ângulo `axis`
    const cs = Math.cos(2 * axis), sn = Math.sin(2 * axis);
    const x = p.x - c.x, y = p.y - c.y;
    return { ...p, x: c.x + x * cs + y * sn, y: c.y + x * sn - y * cs };
  };
  if (n === 2) return [refl];
  const out: ((p: InkPoint) => InkPoint)[] = [];
  for (let k = 1; k < n; k++) out.push(rot(k));
  if (r.mirror !== false) for (let k = 0; k < n; k++) { const R = rot(k); out.push((p) => R(refl(p))); }
  return out;
}

/** Nova régua a partir de um arraste a→b. */
export function makeRuler(id: string, kind: RulerKind, a: Pt, b: Pt, opts: { points?: 1 | 2 | 3; count?: number; mirror?: boolean } = {}): Ruler {
  const r: Ruler = { id, kind, a, b, visible: true, snap: true };
  if (kind === "perspective") {
    r.points = opts.points ?? 2;
    if (r.points === 3) { const d = len(sub(b, a)) || 300; r.c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + d }; }
  }
  if (kind === "symmetry") { r.count = opts.count ?? 2; r.mirror = opts.mirror ?? true; }
  return r;
}

/** Alça da régua sob o ponto (para arrastar): "a", "b" ou "c". */
export function rulerHandleAt(r: Ruler, p: Pt, tol: number): "a" | "b" | "c" | null {
  const hs: ("a" | "b" | "c")[] = ["a", "b", ...(r.c ? (["c"] as const) : [])];
  for (const h of hs) { const q = r[h]!; if (Math.hypot(q.x - p.x, q.y - p.y) <= tol) return h; }
  return null;
}
