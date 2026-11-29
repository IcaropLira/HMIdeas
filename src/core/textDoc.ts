// Documentos de texto (0.23): o caderno pode ser um documento só de texto, com páginas e subpáginas no mesmo Markdown do
// bloco Página (Hiraku Comic Manager). Fica em `HirakuDoc.text` (`meta.kind = "text"`); o quadro continua existindo por baixo.
// Puro: modelos, saneamento, estatísticas, busca/substituição e exportação (HTML/texto).
import { cleanBlock, type SpecOf, type SubPage } from "./blocks";
import { parsePage, plainText, numberOf, type PBlock, sheetEval } from "./pageMd";
import { flattenPage, pageWords } from "./pageTree";

export type TextFont = "serif" | "sans" | "mono";
export type TextWidth = "narrow" | "normal" | "wide";
export interface TextLook {
  font: TextFont;
  /** Tamanho do corpo em px (14–24). */
  size: number;
  width: TextWidth;
  /** Mostrar como folha (papel com margens) ou contínuo. */
  sheet: boolean;
  /** Entrelinha (1.3–2.2). */
  leading: number;
}
export const DEFAULT_LOOK: TextLook = { font: "serif", size: 17, width: "normal", sheet: true, leading: 1.65 };
export type TextDoc = SpecOf<"page"> & { look?: Partial<TextLook> };

export const lookOf = (t: TextDoc | undefined): TextLook => ({ ...DEFAULT_LOOK, ...(t?.look ?? {}) });

export function cleanLook(raw: unknown): Partial<TextLook> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const out: Partial<TextLook> = {};
  if (r.font === "serif" || r.font === "sans" || r.font === "mono") out.font = r.font;
  if (typeof r.size === "number" && Number.isFinite(r.size)) out.size = Math.max(14, Math.min(24, Math.round(r.size)));
  if (r.width === "narrow" || r.width === "normal" || r.width === "wide") out.width = r.width;
  if (typeof r.sheet === "boolean") out.sheet = r.sheet;
  if (typeof r.leading === "number" && Number.isFinite(r.leading)) out.leading = Math.max(1.3, Math.min(2.2, Math.round(r.leading * 100) / 100));
  return Object.keys(out).length ? out : undefined;
}

export function cleanTextDoc(raw: unknown): TextDoc | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const spec = cleanBlock({ ...(raw as object), kind: "page" });
  if (!spec || spec.kind !== "page") return undefined;
  const look = cleanLook((raw as { look?: unknown }).look);
  return look ? { ...spec, look } : spec;
}

// ---------------- modelos ----------------

export interface TextTemplate { id: string; label: string; icon: string; color: string; title: string; md: string; look?: Partial<TextLook> }
export const TEXT_TEMPLATES: TextTemplate[] = [
  { id: "blank", label: "Em branco", icon: "📄", color: "#6f93ae", title: "", md: "" },
  { id: "article", label: "Artigo", icon: "📰", color: "#8a7fb5", title: "Título do artigo",
    md: "> Resumo em duas ou três frases.\n\n## Introdução\n\n\n## Desenvolvimento\n\n\n## Conclusão\n\n" },
  { id: "notes", label: "Aula", icon: "🎓", color: "#6f9a88", title: "Aula — tema",
    md: "> [!info] ℹ️ Data, professor e matéria\n\n## Pontos principais\n- \n\n## Dúvidas\n- [ ] \n\n## Resumo\n\n", look: { font: "sans" } },
  { id: "meeting", label: "Reunião", icon: "🗓️", color: "#d9a05b", title: "Reunião — assunto",
    md: "**Participantes:** \n\n## Pauta\n1. \n\n## Decisões\n- \n\n## Próximos passos\n- [ ] \n", look: { font: "sans" } },
  { id: "journal", label: "Diário", icon: "🌙", color: "#c487a5", title: "Diário",
    md: "## Hoje\n\n\n## Gratidão\n- \n\n## Amanhã\n- [ ] \n", look: { width: "narrow" } },
  { id: "script", label: "Roteiro", icon: "🎬", color: "#b0605c", title: "Roteiro",
    md: "## Página 1\n\n**Quadro 1** — descrição da cena.\n\n> PERSONAGEM: fala.\n\n**Quadro 2** — \n\n", look: { font: "mono", size: 15 } },
  { id: "project", label: "Projeto", icon: "🚀", color: "#a1887f", title: "Projeto",
    md: "[toc]\n\n## Objetivo\n\n\n## Escopo\n- \n\n## Tarefas\n- [ ] \n\n## Cronograma\n| Etapa | Prazo | Status |\n| --- | --- | --- |\n|  |  |  |\n", look: { font: "sans", width: "wide" } },
  { id: "book", label: "Livro", icon: "📖", color: "#9b9a97", title: "Título do livro",
    md: "[toc]\n\n## Capítulo 1\n\n", look: { width: "narrow", size: 18, leading: 1.8 } },
];

export function makeTextDoc(tpl: TextTemplate = TEXT_TEMPLATES[0], title?: string): TextDoc {
  return { kind: "page", title: title ?? tpl.title, icon: tpl.icon === "📄" ? "" : tpl.icon, md: tpl.md, pages: [], color: tpl.color, ...(tpl.look ? { look: { ...tpl.look } } : {}) };
}

// ---------------- estatísticas ----------------

export interface TextStats { words: number; chars: number; pages: number; minutes: number }
export function textStats(t: TextDoc): TextStats {
  const all = [t.md, ...t.pages.map((p) => p.md)];
  const words = all.reduce((n, m) => n + pageWords(m), 0);
  const chars = all.reduce((n, m) => n + plainText(m).replace(/\s+/g, "").length, 0);
  return { words, chars, pages: t.pages.length + 1, minutes: Math.max(words ? 1 : 0, Math.round(words / 220)) };
}

/** Títulos de uma página (para o painel Estrutura): índice do bloco, nível e texto. */
export function outlineOf(md: string): { i: number; level: number; text: string }[] {
  return parsePage(md).map((b, i) => ({ b, i })).filter(({ b }) => /^h[1-4]$/.test(b.t)).map(({ b, i }) => ({ i, level: +b.t[1], text: plainText(b.txt).trim() || "Sem título" }));
}

// ---------------- busca e substituição ----------------

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export interface TextHit { page: string; title: string; snippet: string; count: number }
/** Procura em todas as páginas (sem diferenciar acentos/maiúsculas). `page` "" = principal. */
export function searchText(t: TextDoc, q: string): TextHit[] {
  const nq = fold(q.trim());
  if (!nq) return [];
  const out: TextHit[] = [];
  const scan = (id: string, title: string, md: string) => {
    const txt = plainText(md).replace(/\n+/g, " ");
    const f = fold(txt);
    let count = 0, first = -1;
    for (let at = f.indexOf(nq); at >= 0; at = f.indexOf(nq, at + nq.length)) { if (first < 0) first = at; count++; }
    if (fold(title).includes(nq)) count++;
    if (!count) return;
    const s = Math.max(0, first - 30);
    out.push({ page: id, title: title || "Sem título", count, snippet: first < 0 ? "" : (s ? "…" : "") + txt.slice(s, first + nq.length + 50).trim() + "…" });
  };
  scan("", t.title, t.md);
  for (const p of t.pages) scan(p.id, p.title, p.md);
  return out;
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Substitui em todas as páginas (exato, diferencia maiúsculas). Devolve o documento e quantas trocas. */
export function replaceAll(t: TextDoc, find: string, by: string): { doc: TextDoc; n: number } {
  if (!find) return { doc: t, n: 0 };
  const re = new RegExp(escRe(find), "g");
  let n = 0;
  const rep = (s: string) => s.replace(re, () => { n++; return by; });
  const doc: TextDoc = { ...t, title: rep(t.title), md: rep(t.md), pages: t.pages.map((p: SubPage) => ({ ...p, title: rep(p.title), md: rep(p.md) })) };
  return { doc: n ? doc : t, n };
}

// ---------------- exportar ----------------

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Markdown de linha → HTML (negrito, itálico, código, riscado, sublinhado, links de página). */
export function inlineHtml(s: string): string {
  return esc(s.replace(/<\/?u>/g, (m) => (m === "<u>" ? "\u0001" : "\u0002")).replace(/<span[^>]*>|<\/span>/g, ""))
    .replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>").replace(/~~(.+?)~~/g, "<s>$1</s>")
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a, b) => `<span class="wl">${b || a}</span>`)
    .replace(/\u0001/g, "<u>").replace(/\u0002/g, "</u>");
}

function blocksHtml(B: PBlock[], sub: (id: string) => string): string {
  let html = "", list: string | null = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  B.forEach((b, i) => {
    const want = b.t === "bul" || b.t === "todo" ? "ul" : b.t === "num" ? "ol" : null;
    if (want !== list) { close(); if (want) { html += want === "ol" ? `<ol start="${numberOf(B, i)}">` : `<ul${b.t === "todo" ? ' class="todo"' : ""}>`; list = want; } }
    const pad = b.ind ? ` style="margin-left:${b.ind * 1.5}em"` : "";
    const tx = inlineHtml(b.txt);
    switch (b.t) {
      case "h1": case "h2": case "h3": case "h4": html += `<${b.t}${pad}>${tx}</${b.t}>`; break;
      case "bul": case "num": html += `<li${pad}>${tx}</li>`; break;
      case "todo": html += `<li${pad}><input type="checkbox" disabled${b.chk ? " checked" : ""}> ${tx}</li>`; break;
      case "quote": html += `<blockquote${pad}>${tx}</blockquote>`; break;
      case "callout": html += `<aside class="callout ${esc(b.kind ?? "note")}"${pad}>${b.ico ? `<span>${b.ico}</span> ` : ""}${tx}</aside>`; break;
      case "toggle": html += `<details open${pad}><summary>${tx}</summary></details>`; break;
      case "code": html += `<pre${pad}><code>${esc(b.txt)}</code></pre>`; break;
      case "eq": html += `<pre class="eq"${pad}>${esc(b.txt)}</pre>`; break;
      case "div": html += "<hr>"; break;
      case "img": if (/^(data:image\/|https?:)/.test(b.txt)) html += `<p${pad}><img src="${esc(b.txt)}" alt=""></p>`; break;
      case "tbl": case "sheet": {
        const R = b.rows ?? [];
        html += `<table${pad}>${R.map((r, ri) => `<tr>${r.map((v, ci) => { const tag = b.t === "tbl" && ri === 0 ? "th" : "td"; return `<${tag}>${inlineHtml(b.t === "sheet" ? sheetEval(R, ri, ci) : v)}</${tag}>`; }).join("")}</tr>`).join("")}</table>`;
        break;
      }
      case "toc": break;
      case "subpg": html += sub(b.txt.startsWith("np:") ? b.txt.slice(3) : ""); break;
      default: html += b.txt.trim() ? `<p${pad}>${tx}</p>` : "";
    }
  });
  close();
  return html;
}

const CSS = `body{font:17px/1.65 Georgia,"Times New Roman",serif;color:#1d1d1f;max-width:720px;margin:48px auto;padding:0 24px}
h1,h2,h3,h4{font-family:system-ui,sans-serif;line-height:1.25}h1.doc{font-size:2.2em;margin-bottom:.2em}
blockquote{border-left:3px solid #ccc;margin:1em 0;padding:.2em 1em;color:#555}aside.callout{background:#f4f2ee;border-radius:8px;padding:.7em 1em;margin:1em 0}
pre{background:#f4f4f5;padding:.8em 1em;border-radius:6px;overflow:auto}code{font-family:ui-monospace,monospace;font-size:.92em}
table{border-collapse:collapse;margin:1em 0}td,th{border:1px solid #ccc;padding:.35em .7em}th{background:#f4f4f5}
ul.todo{list-style:none;padding-left:1em}img{max-width:100%}section.sub{border-top:1px solid #ddd;margin-top:2em;padding-top:1em}
@media print{body{margin:0;max-width:none}section.sub{break-before:page;border:0}}`;

/** Documento inteiro em HTML (subpáginas viram seções na ordem dos links). Bom para imprimir/salvar PDF ou abrir no Word. */
export function textToHtml(t: TextDoc, look: TextLook = lookOf(t)): string {
  const done = new Set<string>();
  const sub = (id: string): string => {
    const p = t.pages.find((x) => x.id === id);
    if (!p || done.has(id)) return "";
    done.add(id);
    return `<section class="sub"><h2>${p.icon ? p.icon + " " : ""}${esc(p.title || "Sem título")}</h2>${blocksHtml(parsePage(p.md), sub)}</section>`;
  };
  let body = blocksHtml(parsePage(t.md), sub);
  for (const p of t.pages) if (!done.has(p.id)) body += sub(p.id); // páginas sem link também saem
  const font = look.font === "sans" ? "system-ui,-apple-system,Segoe UI,sans-serif" : look.font === "mono" ? "ui-monospace,Menlo,Consolas,monospace" : 'Georgia,"Times New Roman",serif';
  const title = t.title || "Documento";
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}body{font-family:${font};font-size:${look.size}px;line-height:${look.leading}}</style></head><body><h1 class="doc">${t.icon ? t.icon + " " : ""}${esc(title)}</h1>${body}</body></html>`;
}

/** Markdown do documento inteiro (subpáginas em toggles, como o Manager lê). */
export const textToMarkdown = (t: TextDoc) => `# ${t.icon ? t.icon + " " : ""}${t.title || "Sem título"}\n\n${flattenPage(t, true).md}`;

/** Texto puro (sem marcação). */
export function textToPlain(t: TextDoc): string {
  const one = (title: string, md: string) => `${title}\n\n${parsePage(md).filter((b) => b.t !== "subpg" && b.t !== "toc").map((b) => (b.rows ? b.rows.map((r) => r.join("\t")).join("\n") : plainText(b.txt))).join("\n")}`;
  return [one(t.title || "Sem título", t.md), ...t.pages.map((p) => one(p.title || "Sem título", p.md))].join("\n\n\n");
}
