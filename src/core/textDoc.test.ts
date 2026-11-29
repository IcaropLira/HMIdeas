import { describe, expect, it } from "vitest";
import { TEXT_TEMPLATES, cleanTextDoc, lookOf, makeTextDoc, outlineOf, replaceAll, searchText, textStats, textToHtml, textToMarkdown, textToPlain } from "./textDoc";
import { createDoc, normalizeDoc } from "./model";

const doc = () => ({
  ...makeTextDoc(TEXT_TEMPLATES[0], "Meu texto"),
  md: "# Começo\nOlá **mundo** e *ação*.\n- um\n- dois\n▤ [[np:a]]\n",
  pages: [{ id: "a", parentId: "", title: "Capítulo", icon: "📖", md: "## Parte\nAção final com Ação." }],
});

describe("documento de texto (0.23)", () => {
  it("modelos viram documentos válidos e o saneamento guarda a aparência", () => {
    for (const t of TEXT_TEMPLATES) expect(cleanTextDoc(makeTextDoc(t))).toBeTruthy();
    const c = cleanTextDoc({ title: "x", md: "oi", pages: [], look: { font: "mono", size: 99, width: "zzz", leading: 9 } })!;
    expect(c.look).toEqual({ font: "mono", size: 24, leading: 2.2 });
    expect(lookOf(c).width).toBe("normal");
    expect(cleanTextDoc(null)).toBeUndefined();
  });

  it("entra e sai do .hiraku com meta.kind", () => {
    const d = { ...createDoc(), meta: { kind: "text" }, text: doc() };
    const n = normalizeDoc(JSON.parse(JSON.stringify(d)));
    expect(n.meta?.kind).toBe("text");
    expect(n.text?.pages[0].title).toBe("Capítulo");
    expect(normalizeDoc(createDoc()).text).toBeUndefined();
  });

  it("estatísticas, estrutura e busca sem acento", () => {
    const t = doc();
    const s = textStats(t);
    expect(s.pages).toBe(2);
    expect(s.words).toBeGreaterThan(8);
    expect(outlineOf(t.md)).toEqual([{ i: 0, level: 1, text: "Começo" }]);
    const hits = searchText(t, "acao");
    expect(hits.map((h) => [h.page, h.count])).toEqual([["", 1], ["a", 2]]);
  });

  it("substituir em todas as páginas conta as trocas", () => {
    const r = replaceAll(doc(), "Ação", "Fim");
    expect(r.n).toBe(2);
    expect(r.doc.pages[0].md).toContain("Fim final com Fim");
    expect(replaceAll(doc(), "", "x").n).toBe(0);
  });

  it("exporta HTML, Markdown e texto puro com as subpáginas", () => {
    const t = doc();
    const html = textToHtml(t);
    expect(html).toContain("<strong>mundo</strong>");
    expect(html).toContain("<ul><li>um</li><li>dois</li></ul>");
    expect(html).toContain('<section class="sub"><h2>📖 Capítulo</h2>');
    expect(html).not.toContain("<script");
    expect(textToMarkdown(t)).toContain("<details><summary>📖 Capítulo</summary>");
    expect(textToPlain(t)).toContain("Olá mundo e ação.");
    const evil = { ...t, md: "<img src=x onerror=alert(1)>" };
    expect(textToHtml(evil)).not.toContain("<img src=x");
  });
});
