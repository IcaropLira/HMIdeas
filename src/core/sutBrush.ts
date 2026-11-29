// Pincéis do Clip Studio Paint (.sut) → pincéis do HM Ideas (0.20). Puro: lê o banco SQLite do arquivo, a variante
// do pincel (tamanho, espaçamento, dureza, fluxo, pressão, giro, spray, variação de cor, textura) e as imagens de
// ponta/textura dos materiais embutidos (a miniatura PNG de cada material; o dado original vem cifrado).
// O que o motor do HM Ideas não reproduz (aquarela, mistura de cor, pincel duplo) é ignorado com aviso.
import { OutlineBrush } from "./brushes";
import { DabTip } from "./engine";
import { SqlRow, SqliteFile, readTar } from "./sqlite";
import { bytesHash } from "./assets";

export interface SutImage { id: string; png: Uint8Array }
export interface SutBrush {
  brush: OutlineBrush;
  /** PNG da ponta (preto/cinza sobre transparente) — a UI converte em branco + alfa antes de registrar. */
  tip?: SutImage;
  /** PNG da textura de papel. */
  texture?: SutImage;
  /** Espessura sugerida em px (o tamanho do pincel no CSP). */
  size: number;
  /** O que não foi possível reproduzir. */
  notes: string[];
}

const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const blob = (v: unknown) => (v instanceof Uint8Array ? v : null);

/** Efeito de pressão/aleatório de um parâmetro ("Effector" do CSP): flags (0x10 pressão, 0x80 aleatório) e mínimo em %. */
export function effector(b: Uint8Array | null): { pressure: boolean; random: boolean; min: number } {
  if (!b || b.length < 20) return { pressure: false, random: false, min: 0 };
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const flags = dv.getUint32(8);
  return { pressure: !!(flags & 0x10), random: !!(flags & 0x80), min: Math.max(0, Math.min(100, dv.getUint32(12))) / 100 };
}

/** Caminhos de material citados num blob (UTF-16 little-endian, como ".:13:90:…:data:material_0.layer"). */
export function materialPaths(b: Uint8Array | null): string[] {
  if (!b) return [];
  const out = new Set<string>();
  for (const off of [0, 1]) {
    let s = "";
    for (let i = off; i + 1 < b.length; i += 2) {
      const c = b[i] | (b[i + 1] << 8);
      s += c >= 32 && c < 0xd800 ? String.fromCharCode(c) : "\n";
    }
    for (const m of s.match(/\.:[^\n]*?material_\d+\.layer/g) ?? []) out.add(m);
  }
  return [...out];
}

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "pincel";

export function parseSut(bytes: Uint8Array): SutBrush {
  const db = new SqliteFile(bytes);
  const node = db.rows("Node")[0];
  if (!node) throw new Error("Arquivo .sut sem pincel.");
  const variants = db.rows("Variant");
  const v: SqlRow | undefined = variants.find((x) => x.VariantID === node.NodeVariantID) ?? variants.find((x) => x.BrushSize != null);
  if (!v) throw new Error("Arquivo .sut sem ajustes de pincel.");
  const name = typeof node.NodeName === "string" && node.NodeName.trim() ? node.NodeName.trim() : "Pincel do Clip Studio";
  const mats = db.rows("MaterialFile");
  const notes: string[] = [];

  const imageFor = (paths: string[]): SutImage | undefined => {
    for (const p of paths) {
      const m = mats.find((x) => x.OriginalPath === p || (typeof x.OriginalPath === "string" && x.OriginalPath.endsWith(p.slice(-40))));
      const data = blob(m?.FileData);
      if (!data) continue;
      const png = readTar(data).get("thumbnail/thumbnail.png");
      if (png) return { id: `sut:${bytesHash(png)}`, png: png.slice() };
    }
    return undefined;
  };

  const size = Math.max(0.5, n(v.BrushSize, 10));
  const sizeFx = effector(blob(v.BrushSizeEffector));
  const flowFx = effector(blob(v.BrushFlowEffector));
  const opFx = effector(blob(v.BrushOpacityEffector));
  const rotFx = n(v.BrushRotationEffector);
  const useImage = n(v.BrushUsePatternImage) === 1;
  const tip = useImage ? imageFor(materialPaths(blob(v.BrushPatternImageArray))) : undefined;
  if (useImage && !tip) notes.push("imagem da ponta não encontrada (usei ponta redonda)");
  const texImg = blob(v.TextureImage) ? imageFor(materialPaths(blob(v.TextureImage))) : undefined;

  const spray = n(v.BrushUseSpray) === 1;
  const colorJit = n(v.BrushChangePatternColor) === 1;
  const dabTip: Partial<DabTip> = {
    spacing: Math.max(0.01, n(v.BrushInterval, 10) / 100),
    hardness: Math.max(0, Math.min(1, n(v.BrushHardness, 100) / 100)),
    flow: Math.max(0.01, Math.min(1, n(v.BrushFlow, 100) / 100)),
    roundness: Math.max(0.05, Math.min(1, n(v.BrushThickness, 100) / 100)),
    angle: -n(v.BrushRotation),
    follow: false,
    jitter: 0,
    ...(tip ? { image: tip.id } : {}),
    ...(rotFx & 0x80 ? { rotRandom: Math.max(0, Math.min(1, n(v.BrushRotationRandomScale, 100) / 100)) } : {}),
    ...(spray ? { scatter: Math.max(0.05, Math.min(8, n(v.BrushSpraySize, 2) / size)), count: Math.max(1, Math.min(16, Math.round(n(v.BrushSprayDensity, 1)))) } : {}),
    ...(spray && (n(v.BrushRotationEffectorInSpray) & 0x80) ? { rotRandom: Math.max(0, Math.min(1, n(v.BrushRotationRandomInSpray, 100) / 100)) } : {}),
    ...(colorJit ? { hueJ: Math.min(1, n(v.BrushHueChange) / 180), satJ: Math.min(1, n(v.BrushSaturationChange) / 100), valJ: Math.min(1, n(v.BrushValueChange) / 100) } : {}),
  };
  if (n(v.BrushUseWaterColor) === 1) notes.push("aquarela/mistura de cores não reproduzida (pinta com a cor pura)");
  if (n(v.UseDualBrush) === 1) notes.push("pincel duplo não reproduzido");

  const fr = n(v.FlickerReduction, 2);
  const brush: OutlineBrush = {
    kind: "outline",
    id: `csp-${slug(name)}-${bytesHash(new TextEncoder().encode(`${name}|${n(v.VariantID)}|${size}`))}`,
    label: name,
    // o CSP mede em px de telas grandes (~5000 px); aqui uma folha tem ~800–2500 px: 1/24 × a espessura do controle (~4)
    size: Math.round(Math.max(0.5, Math.min(30, size / 24)) * 100) / 100,
    thinning: sizeFx.pressure ? 0.85 : 0,
    simThinning: 0,
    minSize: sizeFx.pressure ? Math.max(0.02, sizeFx.min) : 1,
    smoothing: Math.min(0.8, 0.25 + fr * 0.05),
    streamline: Math.min(0.8, fr * 0.06),
    taper: n(v.BrushUseIn) === 1 || n(v.BrushUseOut) === 1 ? 0.15 : 0,
    round: true,
    opacity: Math.max(0.05, Math.min(1, n(v.Opacity, 100) / 100)),
    blend: "normal",
    render: "dab",
    tip: dabTip,
    pressureOpacity: flowFx.pressure || opFx.pressure ? Math.max(0, 1 - Math.max(flowFx.pressure ? flowFx.min : 0, opFx.pressure ? opFx.min : 0)) : 0,
    hint: `Importado do Clip Studio (${Math.round(size)} px).`,
    ...(texImg ? { texture: { id: texImg.id, scale: Math.max(0.1, Math.min(8, n(v.TextureScale2, 100) / 100)), density: Math.max(0, Math.min(1, n(v.TextureDensity, 50) / 100)) } } : {}),
  };
  return { brush, tip, texture: texImg, size, notes };
}
