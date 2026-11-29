// Desfocar e esfumar (ferramenta "blur"): o traço não pinta tinta. Os carimbos dele viram uma MÁSCARA (alfa = onde e
// quanto age) e este filtro troca, dentro dela, o que já está desenhado EMBAIXO (a "back texture" do Pixi, que exige o
// back buffer ligado) por uma versão desfocada ou arrastada ao longo do traço.
//  • Desfocar: média em disco (espiral de ouro) de raio `radius`.
//  • Esfumar: média do que ficou "para trás" na direção do traço. A direção de cada carimbo vem na COR dele
//    (r, g = 0.5 + 0.5·dx, 0.5 + 0.5·dy; ver InkNode.setDabs), então um único passo cobre traços com curvas.
// A saída SUBSTITUI a área do filtro (modo "hm-replace" = ONE, ZERO, registrado no WebGL na primeira vez):
// mix(original, efeito, cobertura). Assim o desfoque também tira nitidez de dentro dos traços em fundo transparente
// (compor "por cima" só espalharia a cor para fora).
import { Container, Filter, FilterSystem, GlProgram, RenderSurface, Texture, UniformGroup } from "pixi.js";

const VERT = `in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void)
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    gl_Position = vec4(position, 0.0, 1.0);
    vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}
`;

const FRAG = `in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform sampler2D uBackTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform float uRadius;
uniform float uMode;
uniform float uStrength;

vec4 back(vec2 off)
{
    vec2 lo = 0.5 * uInputSize.zw;
    vec2 hi = (uOutputFrame.zw - 0.5) * uInputSize.zw;
    return texture(uBackTexture, clamp(vTextureCoord + off * uInputSize.zw, lo, hi));
}

void main(void)
{
    vec4 m = texture(uTexture, vTextureCoord);
    // cobertura dos carimbos (a forma do pincel) × força
    float c = clamp(m.a, 0.0, 1.0) * uStrength;
    vec4 orig = back(vec2(0.0));
    if (c <= 0.002) { finalColor = orig; return; }
    vec2 dir = vec2(0.0);
    if (uMode > 0.5) {
        dir = (m.rg / max(m.a, 0.001)) * 2.0 - 1.0;
        float len = length(dir);
        dir = len > 0.001 ? dir / len : vec2(0.0);
    }
    vec4 acc = vec4(0.0);
    float wsum = 0.0;
    if (uMode < 0.5) {
        for (int i = 0; i < 64; i++) {
            float fi = float(i);
            float r = sqrt((fi + 0.5) / 64.0) * uRadius;
            float a = fi * 2.39996323;
            float w = 1.0 - 0.6 * (r / max(uRadius, 0.001));
            acc += back(vec2(cos(a), sin(a)) * r) * w;
            wsum += w;
        }
    } else {
        for (int i = 0; i < 28; i++) {
            float t = float(i) / 27.0;
            float w = 1.0 - 0.75 * t;
            acc += back(-dir * t * uRadius) * w;
            wsum += w;
        }
    }
    finalColor = mix(orig, acc / wsum, c);
}
`;

let program: GlProgram | null = null;
const REPLACE = "hm-replace";

export class EffectFilter extends Filter {
  /** Raio do efeito em unidades do MUNDO (convertido para pixels da tela a cada quadro pela escala do nó). */
  radiusWorld = 10;
  mode: "blur" | "smudge" = "blur";
  /** Força (0..1): quanto do efeito entra onde o pincel cobre inteiro. */
  strength = 1;
  private node: Container;
  private u: UniformGroup<{ uRadius: { value: number; type: "f32" }; uMode: { value: number; type: "f32" }; uStrength: { value: number; type: "f32" } }>;

  constructor(node: Container) {
    program ??= GlProgram.from({ vertex: VERT, fragment: FRAG, name: "hm-effect" });
    const u = new UniformGroup({ uRadius: { value: 10, type: "f32" }, uMode: { value: 0, type: "f32" }, uStrength: { value: 1, type: "f32" } });
    super({ glProgram: program, blendRequired: true, resources: { effectUniforms: u, uBackTexture: Texture.EMPTY } });
    this.u = u;
    this.node = node;
    // o filtro precisa enxergar o que está ao redor do traço (o desfoque puxa cor de até `raio` px de distância):
    // margem lida pelo Pixi ao montar a área do filtro, já na escala (zoom) do quadro atual
    Object.defineProperty(this, "padding", { get: () => Math.ceil(this.radiusPx()) + 2, set: () => {}, configurable: true });
  }

  private radiusPx() {
    const m = this.node.worldTransform;
    return Math.max(0.5, this.radiusWorld * Math.hypot(m.a, m.b));
  }

  apply(fs: FilterSystem, input: Texture, output: RenderSurface, clearMode: boolean) {
    const r = fs.renderer as unknown as { gl?: WebGL2RenderingContext; state?: { blendModesMap?: Record<string, number[]> } };
    const map = r.state?.blendModesMap;
    if (r.gl && map && !map[REPLACE]) map[REPLACE] = [r.gl.ONE, r.gl.ZERO];
    if (map?.[REPLACE] && (this.blendMode as string) !== REPLACE) this.blendMode = REPLACE as never;
    this.u.uniforms.uRadius = this.radiusPx();
    this.u.uniforms.uMode = this.mode === "smudge" ? 1 : 0;
    this.u.uniforms.uStrength = this.strength;
    fs.applyFilter(this, input, output, clearMode);
  }
}
