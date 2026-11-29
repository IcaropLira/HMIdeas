import { describe, expect, it } from "vitest";
import { crc32, zipStore } from "./zip";
import { runsOf, textToDocx } from "./docx";
import { addVersion, makeTextDoc, removeVersion, restoreVersion, wantsAutoVersion, cleanTextDoc, TEXT_TEMPLATES, MAX_VERSIONS } from "./textDoc";

const dec = new TextDecoder();
/** Lê um zip "guardado" (método 0). */
function unzip(z: Uint8Array): Record<string, string> {
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const out: Record<string, string> = {};
  for (let i = 0; dv.getUint32(i, true) === 0x04034b50; ) {
    const n = dv.getUint16(i + 26, true), size = dv.getUint32(i + 18, true);
    const name = dec.decode(z.subarray(i + 30, i + 30 + n));
    out[name] = dec.decode(z.subarray(i + 30 + n, i + 30 + n + size));
    i += 30 + n + size;
  }
  return out;
}

describe("zip e .docx (0.26)", () => {
  it("crc32 e zip guardado", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const z = zipStore([{ name: "a.txt", data: "olá" }, { name: "b/c.xml", data: "<x/>" }]);
    expect(unzip(z)).toEqual({ "a.txt": "olá", "b/c.xml": "<x/>" });
  });

  it("trechos de formatação", () => {
    expect(runsOf("a **b** *c* ~~d~~ `e` <u>f</u>")).toEqual([
      { t: "a " }, { t: "b", b: true }, { t: " " }, { t: "c", i: true }, { t: " " }, { t: "d", s: true }, { t: " " }, { t: "e", code: true }, { t: " " }, { t: "f", u: true },
    ]);
  });

  it("documento com títulos, listas, tabela e subpágina", () => {
    const t = { ...makeTextDoc(TEXT_TEMPLATES[0], "Relatório <1>"), md: "# Intro\nOlá **mundo**\n- a\n1. b\n- [x] c\n| A | B |\n| --- | --- |\n| 1 | 2 |\n▤ [[np:p1]]\n", pages: [{ id: "p1", parentId: "", title: "Anexo", icon: "", md: "texto" }] };
    const files = unzip(textToDocx(t, { font: "sans", size: 16, leading: 1.5 }));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/_rels/document.xml.rels"]));
    const d = files["word/document.xml"];
    expect(d).toContain("Relatório &lt;1&gt;");
    expect(d).toContain('<w:pStyle w:val="Heading1"/>');
    expect(d).toContain("<w:b/>");
    expect(d).toContain("<w:tbl>");
    expect(d).toContain("☑");
    expect(d).toContain('w:type="page"');
    expect(d).toContain("Anexo");
    expect(files["word/styles.xml"]).toContain('w:ascii="Calibri"');
    expect(files["word/styles.xml"]).toContain('w:val="24"'); // 16 px = 12 pt = 24 meios-pontos
  });
});

describe("versões do texto (0.26)", () => {
  it("guarda só quando muda, restaura guardando a atual, limita a quantidade", () => {
    let t = { ...makeTextDoc(), md: "um" };
    expect(wantsAutoVersion(t, 0)).toBe(true);
    t = addVersion(t, 1000);
    expect(t.versions).toHaveLength(1);
    expect(addVersion(t, 2000)).toBe(t); // nada mudou
    expect(wantsAutoVersion({ ...t, md: "dois" }, 1000 + 5 * 60_000)).toBe(false);
    expect(wantsAutoVersion({ ...t, md: "dois" }, 1000 + 11 * 60_000)).toBe(true);
    t = { ...t, md: "dois" };
    const r = restoreVersion(t, 1000, 3000);
    expect(r.md).toBe("um");
    expect(r.versions!.at(-1)).toMatchObject({ md: "dois", label: "Antes de restaurar" });
    expect(removeVersion(r, 1000).versions).toHaveLength(1);
    let many = t;
    for (let i = 0; i < MAX_VERSIONS + 5; i++) many = addVersion({ ...many, md: "v" + i }, 10_000 + i);
    expect(many.versions).toHaveLength(MAX_VERSIONS);
    expect(cleanTextDoc(JSON.parse(JSON.stringify(many)))!.versions).toHaveLength(MAX_VERSIONS);
  });
});
