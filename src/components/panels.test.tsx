// Fumaça: os painéis novos montam sem erro e mostram o que devem.
// Renderização no servidor (sem DOM): no servidor o zustand lê o estado INICIAL, então aqui valem os padrões.
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { listBrushes } from "../core/brushes";
import { PALETTES } from "../core/color";
import { BrushPanel } from "./BrushPanel";
import { ColorPicker } from "./ColorPicker";
import { WebGLNotice, WebGLNoticeView } from "./WebGLNotice";

describe("BrushPanel", () => {
  const html = renderToString(<BrushPanel />);

  it("lista todos os brushes, cada um com pré-visualização", () => {
    for (const b of listBrushes()) expect(html).toContain(b.label);
    expect((html.match(/class="bprev"/g) ?? []).length).toBe(listBrushes().length);
    // fita: SVG com o contorno de verdade (não vazio); carimbos (0.30): canvas desenhado com a ponta real no navegador
    const previews = html.match(/<svg class="bprev"[\s\S]*?<\/svg>/g) ?? [];
    const canvases = html.match(/<canvas class="bprev"/g) ?? [];
    expect(previews.filter((p) => /<path d="M/.test(p)).length + canvases.length).toBe(listBrushes().length);
  });

  it("marca a caneta como ativa por padrão e tem o controle de opacidade", () => {
    expect(html).toMatch(/aria-checked="true" class="st-brush on"[^>]*>(?:(?!<\/button>).)*Caneta/s);
    expect(html).toContain("Opacidade");
  });
});

describe("ColorPicker", () => {
  const html = renderToString(<ColorPicker onEyedropper={() => {}} />);

  it("mostra quadrado SV, matiz, hex atual, conta-gotas e paletas", () => {
    expect(html).toContain("cp-sv");
    expect(html).toContain("cp-hue");
    expect(html).toContain('value="#1B2233"');
    expect(html).toContain("Conta-gotas");
    for (const p of PALETTES) expect(html).toContain(p.label);
  });

  it("não mostra 'Recentes' enquanto não há cores recentes", () => {
    expect(html).not.toContain("Recentes");
  });
});

describe("WebGLNotice", () => {
  it("explica o problema e como ligar a aceleração gráfica", () => {
    const html = renderToString(<WebGLNoticeView problem="no-webgl" downloadHref="/download.html" />);
    expect(html).toContain("WebGL");
    expect(html).toContain("aceleração de hardware");
    expect(html).toContain("chrome://gpu");
    expect(html).toContain("/download.html");
  });

  it("não aparece quando está tudo bem (sem problema registrado)", () => {
    expect(renderToString(<WebGLNotice />)).toBe("");
  });
});
