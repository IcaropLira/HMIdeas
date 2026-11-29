// Documento de texto → .docx (0.26), puro. Títulos com os estilos do editor (Título 1–4), listas, tarefas, citação, destaque,
// código, tabelas, divisor, imagens embutidas (data URL) e negrito/itálico/sublinhado/riscado/código no texto. Subpáginas viram
// seções com quebra de página, na ordem dos links (as sem link no fim).
import { parsePage, plainText, numberOf, sheetEval, type PBlock } from "./pageMd";
import type { TextDoc } from "./textDoc";
import { zipStore, type ZipEntry } from "./zip";

const x = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

interface Run { t: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; code?: boolean }
/** Markdown de linha → trechos com formatação. */
export function runsOf(md: string): Run[] {
  const src = md.replace(/<span[^>]*>|<\/span>/g, "").replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a, b) => b || a);
  const out: Run[] = [];
  const st = { b: false, i: false, u: false, s: false };
  let buf = "";
  const push = (code = false) => { if (buf) out.push({ t: buf, ...(st.b ? { b: true } : {}), ...(st.i ? { i: true } : {}), ...(st.u ? { u: true } : {}), ...(st.s ? { s: true } : {}), ...(code ? { code: true } : {}) }); buf = ""; };
  for (let k = 0; k < src.length; ) {
    if (src.startsWith("**", k)) { push(); st.b = !st.b; k += 2; continue; }
    if (src.startsWith("~~", k)) { push(); st.s = !st.s; k += 2; continue; }
    if (src.startsWith("<u>", k)) { push(); st.u = true; k += 3; continue; }
    if (src.startsWith("</u>", k)) { push(); st.u = false; k += 4; continue; }
    if (src[k] === "`") { const e = src.indexOf("`", k + 1); if (e > k) { push(); buf = src.slice(k + 1, e); push(true); k = e + 1; continue; } }
    // itálico: abre antes de algo que não é espaço; fecha depois de algo que não é espaço
    if (src[k] === "*" && (st.i ? src[k - 1] !== " " : src[k + 1] !== " " && k + 1 < src.length)) { push(); st.i = !st.i; k += 1; continue; }
    buf += src[k++];
  }
  push();
  return out;
}

const runXml = (r: Run, extra = "") => {
  const pr = `${r.b ? "<w:b/>" : ""}${r.i ? "<w:i/>" : ""}${r.u ? '<w:u w:val="single"/>' : ""}${r.s ? "<w:strike/>" : ""}${r.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:shd w:val="clear" w:fill="EEEEEE"/>' : ""}${extra}`;
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${x(r.t)}</w:t></w:r>`;
};
const para = (runs: string, ppr = "") => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${runs}</w:p>`;
const ind = (n: number, hang = 0) => (n || hang ? `<w:ind w:left="${n * 360 + hang}"${hang ? ` w:hanging="${hang}"` : ""}/>` : "");

interface Media { name: string; data: Uint8Array; ext: string }

function decodeDataUrl(u: string): { data: Uint8Array; ext: string; w: number; h: number } | null {
  const m = /^data:image\/(png|jpe?g|gif);base64,([A-Za-z0-9+/=]+)$/.exec(u);
  if (!m) return null;
  const bin = atob(m[2]);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const ext = m[1] === "jpg" ? "jpeg" : m[1];
  let w = 480, h = 320;
  if (ext === "png" && data.length > 24) { const dv = new DataView(data.buffer); w = dv.getUint32(16); h = dv.getUint32(20); }
  else if (ext === "gif" && data.length > 10) { w = data[6] | (data[7] << 8); h = data[8] | (data[9] << 8); }
  else if (ext === "jpeg") {
    for (let i = 2; i + 9 < data.length; ) {
      if (data[i] !== 0xff) break;
      const mk = data[i + 1], len = (data[i + 2] << 8) | data[i + 3];
      if (mk >= 0xc0 && mk <= 0xc3) { h = (data[i + 5] << 8) | data[i + 6]; w = (data[i + 7] << 8) | data[i + 8]; break; }
      i += 2 + len;
    }
  }
  return { data, ext, w: w || 480, h: h || 320 };
}

function blocksXml(B: PBlock[], media: Media[], sub: (id: string) => string): string {
  let out = "";
  B.forEach((b, i) => {
    const r = runsOf(b.txt).map((q) => runXml(q)).join("");
    switch (b.t) {
      case "h1": case "h2": case "h3": case "h4": out += para(r, `<w:pStyle w:val="Heading${b.t[1]}"/>${ind(b.ind)}`); break;
      case "bul": out += para(runXml({ t: "•\t" }) + r, `${ind(b.ind, 360)}`); break;
      case "num": out += para(runXml({ t: `${numberOf(B, i)}.\t` }) + r, `${ind(b.ind, 360)}`); break;
      case "todo": out += para(runXml({ t: b.chk ? "☑\t" : "☐\t" }) + r, `${ind(b.ind, 360)}`); break;
      case "toggle": out += para(runXml({ t: "▸ " }) + r, ind(b.ind)); break;
      case "quote": out += para(r, `<w:pStyle w:val="Quote"/>${ind(b.ind)}`); break;
      case "callout": out += para((b.ico ? runXml({ t: b.ico + " " }) : "") + r, `<w:pStyle w:val="Callout"/>${ind(b.ind)}`); break;
      case "code": case "eq":
        for (const line of b.txt.split("\n")) out += para(runXml({ t: line || " ", code: true }), `<w:pStyle w:val="Code"/>`);
        break;
      case "div": out += para("", '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BBBBBB"/></w:pBdr>'); break;
      case "img": {
        const d = decodeDataUrl(b.txt);
        if (!d) break;
        const n = media.length + 1, rid = `rIdImg${n}`;
        media.push({ name: `image${n}.${d.ext}`, data: d.data, ext: d.ext });
        const maxW = 6 * 914400, k = Math.min(1, maxW / (d.w * 9525));
        const cx = Math.round(d.w * 9525 * k), cy = Math.round(d.h * 9525 * k);
        out += para(`<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Imagem ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`);
        break;
      }
      case "tbl": case "sheet": {
        const R = b.rows ?? [];
        if (!R.length) break;
        const cols = Math.max(...R.map((row) => row.length)), cw = Math.floor(9000 / cols);
        out += `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${cw * cols}" w:type="dxa"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${cw}"/>`.repeat(cols)}</w:tblGrid>${R.map((row, ri) => `<w:tr>${row.map((v, ci) => {
          const txt = b.t === "sheet" ? sheetEval(R, ri, ci) : v;
          return `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/>${b.t === "tbl" && ri === 0 ? '<w:shd w:val="clear" w:fill="F2F2F2"/>' : ""}</w:tcPr>${para(runsOf(txt).map((q) => runXml({ ...q, ...(b.t === "tbl" && ri === 0 ? { b: true } : {}) })).join(""))}</w:tc>`;
        }).join("")}</w:tr>`).join("")}</w:tbl>${para("")}`;
        break;
      }
      case "toc": break;
      case "subpg": out += sub(b.txt.startsWith("np:") ? b.txt.slice(3) : ""); break;
      default: out += para(r, ind(b.ind));
    }
  });
  return out;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="FONT" w:hAnsi="FONT" w:eastAsia="FONT" w:cs="FONT"/><w:sz w:val="SIZE"/><w:szCs w:val="SIZE"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="LINE" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="52"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="BBBBBB"/></w:pBdr><w:ind w:left="360"/></w:pPr><w:rPr><w:i/><w:color w:val="555555"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Callout"><w:name w:val="Destaque"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:fill="F4F2EE"/><w:ind w:left="120" w:right="120"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Código"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:fill="F4F4F5"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="BBBBBB"/><w:left w:val="single" w:sz="4" w:color="BBBBBB"/><w:bottom w:val="single" w:sz="4" w:color="BBBBBB"/><w:right w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideH w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideV w:val="single" w:sz="4" w:color="BBBBBB"/></w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;

/** Arquivo .docx do documento de texto. `font`/`size` (px) / `leading` vêm da aparência. */
export function textToDocx(t: TextDoc, look: { font: "serif" | "sans" | "mono"; size: number; leading: number }): Uint8Array {
  const media: Media[] = [];
  const done = new Set<string>();
  const sub = (id: string): string => {
    const p = t.pages.find((q) => q.id === id);
    if (!p || done.has(id)) return "";
    done.add(id);
    return para('<w:r><w:br w:type="page"/></w:r>') + para(runXml({ t: (p.icon ? p.icon + " " : "") + (p.title || "Sem título") }), '<w:pStyle w:val="Heading1"/>') + blocksXml(parsePage(p.md), media, sub);
  };
  let body = para(runXml({ t: (t.icon ? t.icon + " " : "") + (t.title || "Sem título") }), '<w:pStyle w:val="Title"/>') + blocksXml(parsePage(t.md), media, sub);
  for (const p of t.pages) if (!done.has(p.id)) body += sub(p.id);
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const font = look.font === "sans" ? "Calibri" : look.font === "mono" ? "Consolas" : "Georgia";
  const half = Math.round(look.size * 0.75 * 2); // px → pt → meio-ponto
  const files: ZipEntry[] = [
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: "docProps/core.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(t.title || "Documento")}</dc:title><dc:creator>HM Ideas</dc:creator></cp:coreProperties>` },
    { name: "word/_rels/document.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map((m, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join("")}</Relationships>` },
    { name: "word/document.xml", data: doc },
    { name: "word/styles.xml", data: STYLES.replace(/FONT/g, font).replace(/SIZE/g, String(half)).replace("LINE", String(Math.round(look.leading * 240))) },
    ...media.map((m) => ({ name: `word/media/${m.name}`, data: m.data })),
  ];
  return zipStore(files);
}

/** Texto puro de uma página (usado na contagem por página). */
export const pagePlain = (md: string) => plainText(md);
