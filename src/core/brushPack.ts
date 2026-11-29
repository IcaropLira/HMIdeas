// Pack de pincéis de pintura (0.32): 36 pincéis prontos em 5 pastas (básicos, tradicional, mistura, materiais
// e acabamento), feitos só com o motor que já existe (formas de ponta, texturas geradas, dinâmicas, mistura com o papel,
// bordas molhadas, modos de mesclagem). Puro: sem React nem Pixi. Os pincéis são nativos (não podem ser apagados;
// "Duplicar" cria uma cópia editável). `use` faz o pincel trocar de ferramenta (borrachas e esfumar).
import { Brush, BrushUse, registerNativeBrush } from "./brushes";
import { CurvePreset, ParamDyn } from "./dynamics";
import { DabTip } from "./engine";

/** Pressão → parâmetro: `min` é o fator com a caneta encostando de leve (mouse e dedo contam como pressão total). */
const P = (min: number, preset: CurvePreset = "linear"): ParamDyn => ({ on: true, sensor: "pressure", curve: { preset }, min });
/** Sorteio novo a cada carimbo, entre `min` e 1. */
const R = (min: number): ParamDyn => ({ on: true, sensor: "random", curve: { preset: "linear" }, min });

/** Pastas do pack, na ordem em que aparecem (ids estáveis: a biblioteca do usuário guarda por id). */
export const PACK_FOLDERS = [
  { id: "pack-basico", name: "Básicos", icon: "round" },
  { id: "pack-tradicional", name: "Tradicional", icon: "palette" },
  { id: "pack-mistura", name: "Mistura", icon: "blend" },
  { id: "pack-materiais", name: "Materiais", icon: "leaf" },
  { id: "pack-acabamento", name: "Acabamento", icon: "sparkle" },
] as const;

type FolderId = (typeof PACK_FOLDERS)[number]["id"];

interface Spec {
  id: string;
  label: string;
  folder: FolderId;
  /** Nomes em inglês e sinônimos para a busca do painel. */
  tags: string;
  hint: string;
  size: number;
  tip?: Partial<DabTip>;
  dynamics?: Brush["dynamics"];
  texture?: Brush["texture"];
  taper?: number;
  taperStart?: number;
  opacity?: number;
  blend?: Brush["blend"];
  smoothing?: number;
  streamline?: number;
  defaultColor?: string;
  render?: Brush["render"];
  use?: BrushUse;
}

const SPECS: Spec[] = [
  // ---------- 1. pintura básica ----------
  {
    id: "pack-redondo-duro", label: "Redondo duro", folder: "pack-basico", tags: "hard round contorno chapado",
    hint: "Borda firme e tamanho pela pressão. Para contornos, blocos de cor e formas definidas.",
    size: 2.5, tip: { spacing: 0.05, hardness: 0.95, flow: 1 }, dynamics: { size: P(0.3) }, taper: 0.3,
  },
  {
    id: "pack-redondo-suave", label: "Redondo suave", folder: "pack-basico", tags: "soft round sombra luz degradê",
    hint: "Borda bem macia e fluxo baixo, que vai acumulando. Para sombras suaves, luz difusa e transições.",
    size: 7, tip: { spacing: 0.05, hardness: 0, flow: 0.14 }, dynamics: { size: P(0.5), opacity: P(0.3) },
  },
  {
    id: "pack-chato", label: "Chato", folder: "pack-basico", tags: "flat brush pincel chato planos",
    hint: "Ponta reta que acompanha o traço. Para planos de cor, estruturas e cortes visíveis de pincel.",
    size: 3.5, tip: { shape: "square", spacing: 0.03, hardness: 0.85, flow: 0.9, roundness: 0.3, angle: 90, follow: true },
    dynamics: { size: P(0.5), opacity: P(0.4) }, texture: { id: "gen:canvas", scale: 0.6, density: 0.25 },
  },
  {
    id: "pack-redondo-texturizado", label: "Redondo texturizado", folder: "pack-basico", tags: "textured round granulado",
    hint: "Redondo com grão por dentro: tira o aspecto digital liso. Bom para tudo, do esboço à pintura.",
    size: 3, tip: { spacing: 0.05, hardness: 0.8, flow: 0.85 }, dynamics: { size: P(0.3), opacity: P(0.3) },
    texture: { id: "gen:grain", scale: 1, density: 0.55 }, taper: 0.2,
  },
  {
    id: "pack-opaco", label: "Opaco", folder: "pack-basico", tags: "opaque brush cobrir chapado base",
    hint: "Cobre por completo, sem transparência. Para corrigir áreas e pintar a base.",
    size: 3.5, tip: { spacing: 0.04, hardness: 1, flow: 1 }, dynamics: { size: P(0.6) },
  },
  {
    id: "pack-pressao", label: "Pressão", folder: "pack-basico", tags: "pressure brush sensível",
    hint: "Muito sensível: encostar de leve dá um traço fino e claro; apertar deixa grosso e forte.",
    size: 3, tip: { spacing: 0.04, hardness: 0.85, flow: 1 }, dynamics: { size: P(0.05, "soft"), opacity: P(0.1, "soft") }, taper: 0.5,
  },

  // ---------- 2. tradicional ----------
  {
    id: "pack-guache", label: "Guache", folder: "pack-tradicional", tags: "gouache fosco opaco papel",
    hint: "Tinta fosca e opaca com um pouco do papel aparecendo. Puxa de leve a cor que já está na tela.",
    size: 4, tip: { spacing: 0.04, hardness: 0.7, flow: 0.95, mixCanvas: { amount: 0.08, persist: 0.4 } },
    dynamics: { size: P(0.5), opacity: P(0.7) }, texture: { id: "gen:paper", scale: 1, density: 0.35 },
  },
  {
    id: "pack-pincel-seco", label: "Pincel seco", folder: "pack-tradicional", tags: "dry brush falhado cerdas",
    hint: "Cerdas com pouca tinta: o traço sai falhado e áspero. Para madeira, pedra e textura rústica.",
    size: 4, tip: { shape: "dry", spacing: 0.03, hardness: 0.85, flow: 0.85, follow: true, angle: 90, jitter: 0.1 },
    dynamics: { size: P(0.5), opacity: P(0.3) }, texture: { id: "gen:grain", scale: 1.2, density: 0.45 }, taper: 0.3,
  },
  {
    id: "pack-oleo", label: "Óleo", folder: "pack-tradicional", tags: "oil brush tinta a óleo cerdas mistura",
    hint: "Cerdas que deixam marcas e misturam com a tinta da tela. Para pintura densa e expressiva.",
    size: 4.5, tip: { shape: "bristles", spacing: 0.02, hardness: 0.6, flow: 0.9, follow: true, angle: 90, mixCanvas: { amount: 0.35, persist: 0.8 } },
    dynamics: { size: P(0.5), opacity: P(0.6) }, texture: { id: "gen:canvas", scale: 0.8, density: 0.2 }, taper: 0.2,
  },
  {
    id: "pack-giz", label: "Giz", folder: "pack-tradicional", tags: "chalk giz esboço textura",
    hint: "Borda irregular e textura seca. Para esboço, preenchimento rápido e acabamento texturizado.",
    size: 3, tip: { shape: "chalk", spacing: 0.08, hardness: 0.9, flow: 0.8, rotRandom: 1, jitter: 0.2 },
    dynamics: { size: P(0.5), opacity: P(0.3) }, texture: { id: "gen:grain", scale: 1.2, density: 0.7 },
  },
  {
    id: "pack-carvao", label: "Carvão", folder: "pack-tradicional", tags: "charcoal carvão esboço valores",
    hint: "Mancha escura e granulada, que fica clara com pouca pressão. Para estudos de valor e esboços soltos.",
    size: 3.5, tip: { shape: "chalk", spacing: 0.06, hardness: 0.7, flow: 0.7, roundness: 0.55, angle: 30, rotRandom: 0.15, jitter: 0.2 },
    dynamics: { size: P(0.4), opacity: P(0.1, "soft") }, texture: { id: "gen:paper", scale: 0.8, density: 0.75 }, taper: 0.3,
  },
  {
    id: "pack-pastel", label: "Pastel", folder: "pack-tradicional", tags: "pastel seco macio",
    hint: "Macio e granulado, cobre aos poucos. Para cores suaves, ilustração infantil e pintura delicada.",
    size: 5, tip: { shape: "chalk", spacing: 0.06, hardness: 0.4, flow: 0.5, rotRandom: 1, jitter: 0.15 },
    dynamics: { size: P(0.6), opacity: P(0.2) }, texture: { id: "gen:paper", scale: 1.3, density: 0.5 },
  },
  {
    id: "pack-textura-tela", label: "Textura de tela", folder: "pack-tradicional", tags: "canvas texture brush trama",
    hint: "Mostra a trama de uma tela de pintura dentro do traço, com aspecto de pintura física.",
    size: 5, tip: { spacing: 0.05, hardness: 0.6, flow: 0.7 }, dynamics: { size: P(0.6), opacity: P(0.2) },
    texture: { id: "gen:canvas", scale: 1, density: 0.65 },
  },

  // ---------- 3. mistura ----------
  {
    id: "pack-borrar-cor", label: "Borrar cor", folder: "pack-mistura", tags: "color smudge esfumar arrastar dedo", use: "smudge",
    hint: "Esfumar: arrasta a tinta que já está na tela, como o dedo. Para pele, cabelo, nuvens e fumaça.",
    size: 1, tip: { spacing: 0.05, hardness: 0.3, flow: 0.8 },
  },
  {
    id: "pack-misturador", label: "Misturador", folder: "pack-mistura", tags: "blender misturar suavizar desfocar", use: "blur",
    hint: "Desfocar: suaviza a passagem entre duas cores sem acrescentar tinta. Para gradientes e transições.",
    size: 1, tip: { spacing: 0.06, hardness: 0, flow: 0.6 },
  },
  {
    id: "pack-pincel-umido", label: "Pincel úmido", folder: "pack-mistura", tags: "wet brush molhado aquarela mistura",
    hint: "Tinta molhada: borda mais escura que o miolo e mistura forte com a cor da tela. Para fundos e céus.",
    size: 5, tip: { spacing: 0.04, hardness: 0.35, flow: 0.35, wet: 0.5, mixCanvas: { amount: 0.5, persist: 0.6 } },
    dynamics: { size: P(0.6), opacity: P(0.3) },
  },
  {
    id: "pack-espatula", label: "Espátula", folder: "pack-mistura", tags: "palette knife faca impasto",
    hint: "Lâmina reta que espalha e arrasta a tinta da tela em blocos. Para pedras, montanhas e prédios.",
    size: 5, tip: { shape: "square", spacing: 0.02, hardness: 0.95, flow: 1, roundness: 0.22, angle: 90, follow: true, mixCanvas: { amount: 0.6, persist: 0.9 } },
    dynamics: { size: P(0.7) },
  },

  // ---------- 4. materiais ----------
  {
    id: "pack-rastelo", label: "Rastelo", folder: "pack-materiais", tags: "rake brush linhas paralelas pelo",
    hint: "Várias linhas paralelas de uma vez. Para cabelo, pelos, grama, madeira e tecido.",
    size: 5, tip: { shape: "rake", spacing: 0.015, hardness: 0.95, flow: 1, follow: true, angle: 90 },
    dynamics: { size: P(0.6), opacity: P(0.4) }, taper: 0.4,
  },
  {
    id: "pack-folhagem", label: "Folhagem", folder: "pack-materiais", tags: "foliage folhas árvore arbusto",
    hint: "Folhas espalhadas com giro e tons variados. Para árvores, arbustos e vegetação de fundo.",
    size: 4, tip: { shape: "leaf", spacing: 0.35, hardness: 0.9, flow: 1, roundness: 0.6, rotRandom: 1, scatter: 1.4, count: 2, jitter: 0.5, hueJ: 0.04, satJ: 0.1, valJ: 0.25 },
    dynamics: { size: P(0.5) },
  },
  {
    id: "pack-grama", label: "Grama", folder: "pack-materiais", tags: "grass grama campo chão",
    hint: "Folhas de grama em pé, de alturas variadas. Para campos, chão e paisagens.",
    size: 5, tip: { shape: "leaf", spacing: 0.12, hardness: 0.9, flow: 1, roundness: 0.22, angle: -90, rotRandom: 0.08, scatter: 0.5, count: 3, jitter: 0.55, hueJ: 0.03, valJ: 0.2 },
    dynamics: { size: P(0.5) },
  },
  {
    id: "pack-nuvem", label: "Nuvem", folder: "pack-materiais", tags: "cloud nuvem céu fumaça névoa",
    hint: "Manchas macias e irregulares. Para nuvens, fumaça, névoa e atmosfera.",
    size: 9, tip: { spacing: 0.12, hardness: 0, flow: 0.18, scatter: 0.9, count: 3, jitter: 0.6 },
    dynamics: { size: P(0.5), opacity: P(0.3) }, texture: { id: "gen:paper", scale: 2.5, density: 0.35 },
  },
  {
    id: "pack-pedra", label: "Pedra", folder: "pack-materiais", tags: "stone rocha parede pedra",
    hint: "Fragmentos ásperos de tons variados. Para rochas, paredes, montanhas e superfícies duras.",
    size: 5, tip: { shape: "chalk", spacing: 0.25, hardness: 0.85, flow: 0.85, rotRandom: 1, scatter: 0.8, count: 2, jitter: 0.6, valJ: 0.3 },
    dynamics: { size: P(0.5) }, texture: { id: "gen:grain", scale: 1, density: 0.4 },
  },
  {
    id: "pack-cabelo", label: "Cabelo", folder: "pack-materiais", tags: "hair brush fios mechas",
    hint: "Fios finos com pontas afiladas. Para mechas, brilho no cabelo e pelos de animais.",
    size: 3, tip: { shape: "hair", spacing: 0.015, hardness: 0.9, flow: 0.8, follow: true, angle: 90 },
    dynamics: { size: P(0.15, "soft"), opacity: P(0.2) }, taper: 0.8, taperStart: 0.6, smoothing: 0.5, streamline: 0.3,
  },
  {
    id: "pack-respingo", label: "Respingo", folder: "pack-materiais", tags: "splatter respingo tinta sujeira estrelas",
    hint: "Respingos de tinta espalhados. Para sujeira, poeira, estrelas e textura de fundo.",
    size: 6, tip: { shape: "splatter", spacing: 0.6, hardness: 0.95, flow: 1, rotRandom: 1, scatter: 1.2, count: 2, jitter: 0.7 },
    dynamics: { size: P(0.4) },
  },
  {
    id: "pack-particulas", label: "Partículas", folder: "pack-materiais", tags: "particle brush brilhos faíscas neve poeira",
    hint: "Pontos soltos de tamanhos e brilhos variados. Para brilhos, faíscas, neve, poeira e magia.",
    size: 2.5, tip: { spacing: 0.6, hardness: 0.8, flow: 1, scatter: 5, count: 4, jitter: 0.9, valJ: 0.25 },
    dynamics: { size: R(0.15), opacity: R(0.3) },
  },
  {
    id: "pack-esponja", label: "Esponja", folder: "pack-materiais", tags: "sponge esponja porosa ferrugem",
    hint: "Toques porosos e irregulares. Para musgo, ferrugem, pele envelhecida e superfícies gastas.",
    size: 6, tip: { shape: "chalk", spacing: 0.2, hardness: 0.6, flow: 0.6, rotRandom: 1, scatter: 0.5, count: 2, jitter: 0.3, dual: { shape: "chalk", size: 0.5, spacing: 0.15, scatter: 1.6, count: 3, hardness: 0.6 } },
    dynamics: { opacity: P(0.3) }, texture: { id: "gen:grain", scale: 1.5, density: 0.3 },
  },
  {
    id: "pack-padrao", label: "Padrão", folder: "pack-materiais", tags: "pattern brush repetição enfeite",
    hint: "Repete a mesma forma ao longo do traço. Para enfeites, bordados, tecidos e padrões.",
    size: 3, tip: { shape: "diamond", spacing: 1.4, hardness: 1, flow: 1, roundness: 0.7, follow: true },
    dynamics: { size: P(0.6) },
  },

  // ---------- 5. acabamento ----------
  {
    id: "pack-detalhe-redondo", label: "Detalhe redondo", folder: "pack-acabamento", tags: "detail round detalhes olhos",
    hint: "Ponta pequena e precisa, com traço estabilizado. Para olhos, reflexos e últimos detalhes.",
    size: 0.8, tip: { spacing: 0.04, hardness: 0.95, flow: 1 }, dynamics: { size: P(0.25) }, taper: 0.5, smoothing: 0.45, streamline: 0.25,
  },
  {
    id: "pack-traco-fino", label: "Traço fino", folder: "pack-acabamento", tags: "fine liner linha técnica contorno",
    hint: "Linha de espessura constante, como uma caneta técnica. Para contornos limpos e quadrinhos.",
    size: 0.6, render: "ribbon", smoothing: 0.5, streamline: 0.3,
  },
  {
    id: "pack-brilho", label: "Brilho", folder: "pack-acabamento", tags: "highlight brilho reflexo luz", blend: "add", defaultColor: "#FFF1C9",
    hint: "Soma luz ao que está embaixo. Para reflexos fortes, metal, olhos e pele brilhante.",
    size: 2, tip: { spacing: 0.05, hardness: 0.5, flow: 0.9 }, dynamics: { size: P(0.2), opacity: P(0.3) }, taper: 0.6,
  },
  {
    id: "pack-luz-contorno", label: "Luz de contorno", folder: "pack-acabamento", tags: "rim light luz de recorte borda", blend: "screen", defaultColor: "#9FD6FF",
    hint: "Luz clareando a borda dos objetos. Para destacar personagens e objetos do fundo.",
    size: 2.5, tip: { spacing: 0.05, hardness: 0.6, flow: 0.8 }, dynamics: { size: P(0.3), opacity: P(0.2) }, taper: 0.5,
  },
  {
    id: "pack-veladura", label: "Veladura", folder: "pack-acabamento", tags: "glaze glazing camada transparente",
    hint: "Camada fina e transparente que não escurece dentro do mesmo traço. Para ajustar cor e sombra aos poucos.",
    size: 6, opacity: 0.25, tip: { spacing: 0.05, hardness: 0.4, flow: 1 }, dynamics: { size: P(0.7) },
  },
  {
    id: "pack-textura-acabamento", label: "Textura de acabamento", folder: "pack-acabamento", tags: "texture overlay sobreposição textura final", blend: "overlay", opacity: 0.6,
    hint: "Textura de papel em sobreposição, que acentua luz e sombra. Para dar unidade à pintura no fim.",
    size: 10, tip: { spacing: 0.06, hardness: 0.2, flow: 0.4 }, dynamics: { opacity: P(0.3) }, texture: { id: "gen:paper", scale: 1.6, density: 0.8 },
  },
  {
    id: "pack-grao", label: "Grão", folder: "pack-acabamento", tags: "grain brush ruído filme granulado", blend: "soft-light", opacity: 0.7,
    hint: "Ruído fino em luz suave: deixa a imagem menos digital. Para o acabamento final.",
    size: 10, tip: { spacing: 0.06, hardness: 0.3, flow: 0.5 }, texture: { id: "gen:grain", scale: 1, density: 0.9 },
  },
  {
    id: "pack-borracha-suave", label: "Borracha suave", folder: "pack-acabamento", tags: "soft eraser apagar suave", use: "eraser",
    hint: "Borracha de borda macia que apaga aos poucos. Para suavizar bordas e tirar excesso de cor.",
    size: 1, tip: { spacing: 0.05, hardness: 0, flow: 0.25 },
  },
  {
    id: "pack-borracha-texturizada", label: "Borracha texturizada", folder: "pack-acabamento", tags: "textured eraser apagar textura", use: "eraser",
    hint: "Apaga com borda irregular, deixando falhas. Para bordas naturais, desgaste e efeitos de material.",
    size: 1, tip: { shape: "chalk", spacing: 0.12, hardness: 0.8, flow: 0.6, rotRandom: 1, scatter: 0.35, count: 2, jitter: 0.3 },
  },
];

const folderName = (id: FolderId) => PACK_FOLDERS.find((f) => f.id === id)!.name;

/** Os pincéis do pack, prontos para o registro. */
export const PACK_BRUSHES: Brush[] = SPECS.map((s) => ({
  kind: "outline",
  id: s.id,
  label: s.label,
  size: s.size,
  thinning: 0,
  simThinning: 0,
  smoothing: s.smoothing ?? 0.35,
  streamline: s.streamline ?? 0.15,
  taper: s.taper ?? 0,
  taperStart: s.taperStart ?? 0.5,
  round: true,
  opacity: s.opacity ?? 1,
  blend: s.blend ?? "normal",
  hint: s.hint,
  tags: s.tags,
  group: folderName(s.folder),
  render: s.render ?? "dab",
  ...(s.tip ? { tip: s.tip } : {}),
  ...(s.dynamics ? { dynamics: s.dynamics } : {}),
  ...(s.texture ? { texture: s.texture } : {}),
  ...(s.defaultColor ? { defaultColor: s.defaultColor } : {}),
  ...(s.use ? { use: s.use } : {}),
}));

/** Pasta-semente de cada pincel do pack (core/brushLibrary.ts encaixa os novos nela). */
export const PACK_SEED = PACK_FOLDERS.map((f) => ({ ...f, brushes: SPECS.filter((s) => s.folder === f.id).map((s) => s.id) }));

const PACK_IDS = new Set(SPECS.map((s) => s.id));
/** Pincel do pack? (a barra de ferramentas não lista os 36: eles ficam na biblioteca de pincéis) */
export const isPackBrush = (id: string) => PACK_IDS.has(id);

let done = false;
export function initBrushPack() {
  if (done) return;
  done = true;
  for (const b of PACK_BRUSHES) registerNativeBrush(b);
}
