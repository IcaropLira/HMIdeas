// Editor de documentos de texto (0.23): tela cheia sobre o quadro, com páginas/subpáginas (as do bloco Página), estrutura
// por títulos, busca e substituição, aparência da folha e exportação. O conteúdo é o mesmo Markdown do Hiraku Comic Manager.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { PageBlocks, fileToDataUrl, COLORS } from "./page/PageBlocks";
import { useDoc } from "../core/store";
import { useUI } from "../core/ui";
import { BLOCK_COLORS, mix, type SubPage } from "../core/blocks";
import { flattenPage, moveSubpage, newSubId, removeSubpages } from "../core/pageTree";
import { addVersion, lookOf, outlineOf, removeVersion, replaceAll, restoreVersion, searchText, textStats, textToHtml, textToMarkdown, textToPlain, wantsAutoVersion, type TextDoc, type TextLook } from "../core/textDoc";
import { textToDocx } from "../core/docx";
import { pageWords } from "../core/pageTree";
import { commitText, downloadBytes, downloadText, flushText, isTextDoc, printHtml, updateText, useTextView } from "./textDocActions";

const EMOJIS = "📄 📝 📚 💡 🎯 📌 🧠 🗺️ ✨ 🔥 ⭐ 📅 🎨 🎬 🧪 💰 🗓️ ✅ ❓ 💬 🚀 🏠 🌱 🎵 📷 🧩 ⚙️ 🔑 💎 🏆 📖 ✏️ 🧭 📰 🎓 🌙".split(" ");
type Side = "pages" | "outline" | "find" | "versions" | null;

// ícones (traço 24×24)
const I = {
  back: <path d="M15 5l-7 7 7 7" />,
  undo: <><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></>,
  redo: <><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 000 12h3" /></>,
  pages: <><rect x="4" y="3" width="12" height="16" rx="2" /><path d="M8 21h10a2 2 0 002-2V7" /></>,
  outline: <path d="M4 6h16M8 11h12M8 16h12M4 11h.01M4 16h.01" />,
  find: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>,
  look: <><path d="M4 19l6-14 6 14M6.5 14h7" /><path d="M17 12h4M19 10v4" /></>,
  export: <><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 20h14" /></>,
  board: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 14l3-3 3 3 4-5" /></>,
  bul: <><circle cx="5" cy="7" r="1.3" /><circle cx="5" cy="12" r="1.3" /><circle cx="5" cy="17" r="1.3" /><path d="M9 7h11M9 12h11M9 17h11" /></>,
  num: <><path d="M4 5h2v5M4 10h3M4 14h3l-3 4h3" /><path d="M10 7h10M10 12h10M10 17h10" /></>,
  todo: <><rect x="3" y="4" width="6" height="6" rx="1" /><path d="M4.5 7l1.2 1.2L8 5.6" /><rect x="3" y="14" width="6" height="6" rx="1" /><path d="M12 7h9M12 17h9" /></>,
  quote: <path d="M6 7h4v4l-2 6H5.5l2-6H6zM14 7h4v4l-2 6h-2.5l2-6H14z" />,
  callout: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M8 10h.01M11 10h6M8 14h8" /></>,
  table: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M3 15h18M9 5v14M15 5v14" /></>,
  div: <path d="M3 12h18" />,
  image: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M21 16l-5-5-8 8" /></>,
  toc: <><path d="M4 6h10M7 10h10M7 14h10M4 18h10" /></>,
  code: <path d="M9 8l-4 4 4 4M15 8l4 4-4 4" />,
  eq: <path d="M18 5H6l6 7-6 7h12" />,
  toggle: <path d="M8 6l6 6-6 6" />,
  sub: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
  indent: <path d="M4 6h16M10 12h10M10 18h10M4 10l3 2-3 2" />,
  outdent: <path d="M4 6h16M10 12h10M10 18h10M7 10l-3 2 3 2" />,
  color: <><path d="M6 18l6-14 6 14M8.5 13h7" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  focus: <><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></>,
  history: <><path d="M3 12a9 9 0 103-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
};

function Btn({ ic, label, on, onClick, children }: { ic?: ReactNode; label: string; on?: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    <button className={"td-btn" + (on ? " on" : "")} aria-label={label} title={label} aria-pressed={on}
      onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {ic ? <Icon size={18}>{ic}</Icon> : null}{children}
    </button>
  );
}

const NO_TEXT: TextDoc = { kind: "page", title: "", icon: "", md: "", pages: [], color: "#6f93ae" };

export function TextDocView() {
  const doc = useDoc((s) => s.doc);
  const isText = isTextDoc(doc);
  const { open, sub } = useTextView();
  const home = useUI((s) => s.notebooksOpen);
  // documento de texto aberto (ou trocado por outro de texto): mostra o editor; documento de quadro: esconde
  const was = useRef(false);
  useEffect(() => {
    if (isText && !was.current) useTextView.getState().set({ open: true, sub: "" });
    if (!isText && was.current) { flushText(); useTextView.getState().set({ open: false, sub: "" }); }
    was.current = isText;
  }, [isText]);
  if (!isText || !open || home) return isText && !home ? <BackToText /> : null;
  return <Editor text={doc.text ?? NO_TEXT} sub={sub} />;
}

/** No quadro de um documento de texto: pílula para voltar ao texto. */
function BackToText() {
  return (
    <button className="td-back-pill" onClick={() => useTextView.getState().set({ open: true })} title="Voltar ao texto">
      <Icon size={16}>{I.pages}</Icon> Texto
    </button>
  );
}

function Editor({ text, sub }: { text: TextDoc; sub: string }) {
  const host = useRef<HTMLDivElement>(null);
  const pb = useRef<PageBlocks | null>(null);
  const lastMd = useRef<string>("");
  // no celular a lateral começa fechada (ela cobre o texto)
  const [side, setSide] = useState<Side>(() => (typeof window !== "undefined" && window.innerWidth < 760 ? null : "pages"));
  const [pop, setPop] = useState<"look" | "export" | "icon" | "cover" | "color" | null>(null);
  const [focus, setFocus] = useState(false);
  const [caret, setCaret] = useState("text");
  const [q, setQ] = useState("");
  const [rep, setRep] = useState("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [dragRow, setDragRow] = useState<string | null>(null);
  const look = lookOf(text);
  const current: SubPage | null = text.pages.find((p) => p.id === sub) ?? null;
  const md = current ? current.md : text.md;
  const title = current ? current.title : text.title;
  const icon = current ? current.icon : text.icon;
  const go = (id: string) => { flushText(); useTextView.getState().set({ sub: id }); if (window.innerWidth < 760) setSide(null); };
  const live = () => useDoc.getState().doc.text;
  const curSub = () => useTextView.getState().sub;
  const setMd = (m: string) => {
    lastMd.current = m;
    updateText((t) => { const s = curSub(); return s ? { ...t, pages: t.pages.map((p) => (p.id === s ? { ...p, md: m } : p)) } : { ...t, md: m }; });
  };
  const setTitle = (v: string) => updateText((t) => (current ? { ...t, pages: t.pages.map((p) => (p.id === current.id ? { ...p, title: v } : p)) } : { ...t, title: v }));
  const setIcon = (v: string) => { commitText((t) => (current ? { ...t, pages: t.pages.map((p) => (p.id === current.id ? { ...p, icon: v } : p)) } : { ...t, icon: v })); setPop(null); };
  const setLook = (p: Partial<TextLook>) => commitText((t) => ({ ...t, look: { ...(t.look ?? {}), ...p } }));

  // editor de blocos: monta uma vez
  useLayoutEffect(() => {
    if (!host.current) return;
    lastMd.current = md;
    const ed = new PageBlocks(host.current, md, {
      onChange: setMd,
      openSub: (pid) => go(pid === "_" ? "" : pid),
      makeSub: (t) => { const nid = newSubId(); updateText((x) => ({ ...x, pages: [...x.pages, { id: nid, parentId: curSub(), title: t, icon: "", md: "" }] })); return nid; },
      subInfo: (pid) => {
        const x = live();
        if (!x) return null;
        if (pid === "_") return { title: x.title, icon: x.icon, n: x.pages.filter((p) => !p.parentId).length };
        const p = x.pages.find((y) => y.id === pid);
        return p ? { title: p.title, icon: p.icon, n: x.pages.filter((y) => y.parentId === p.id).length } : null;
      },
      pages: () => { const x = live(); return x ? [{ id: "_", title: x.title, icon: x.icon }, ...x.pages.map((p) => ({ id: p.id, title: p.title, icon: p.icon }))] : []; },
      pickImage: () => new Promise((res) => {
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "image/*";
        inp.onchange = () => { const f = inp.files?.[0]; if (f) void fileToDataUrl(f).then(res); else res(null); };
        inp.click();
      }),
      toast: (m) => useUI.getState().showToast(m),
    });
    ed.onCaret = (t) => setCaret(t);
    pb.current = ed;
    requestAnimationFrame(() => (md.trim() ? ed.focusStart() : document.querySelector<HTMLInputElement>(".td-title")?.focus()));
    return () => { flushText(); ed.destroy(); pb.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // versões automáticas: a cada 10 min de edição e ao sair do editor
  useEffect(() => {
    const auto = () => { flushText(); const t = live(); if (t && wantsAutoVersion(t, Date.now())) commitText((x) => addVersion(x, Date.now())); };
    const id = setInterval(auto, 60_000);
    return () => { clearInterval(id); auto(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // trocou de página ou o conteúdo mudou por fora (desfazer, substituir): recarrega
  useEffect(() => {
    if (!pb.current || md === lastMd.current) return;
    lastMd.current = md;
    pb.current.load(md);
  }, [md, sub]);
  useEffect(() => {
    document.querySelector(".td-scroll")?.scrollTo({ top: 0 });
    setPop(null);
  }, [sub]);
  // a página aberta sumiu (desfazer/excluir): volta para a principal
  useEffect(() => { if (sub && !current) useTextView.getState().set({ sub: "" }); }, [sub, current]);

  // Ctrl+Z / Ctrl+Y pelo histórico do documento (o desfazer nativo do contenteditable se perde a cada redesenho)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {
        e.preventDefault(); e.stopPropagation();
        flushText();
        if (e.key.toLowerCase() === "y" || e.shiftKey) useDoc.getState().redo(); else useDoc.getState().undo();
      } else if (mod && e.key.toLowerCase() === "f") { e.preventDefault(); e.stopPropagation(); setSide("find"); setTimeout(() => document.querySelector<HTMLInputElement>(".td-find input")?.focus()); }
      else if (e.key === "Escape" && pop) { setPop(null); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pop]);

  const tree = useMemo(() => flattenPage(text), [text]);
  const outline = useMemo(() => outlineOf(md), [md]);
  const stats = useMemo(() => textStats(text), [text]);
  const hits = useMemo(() => searchText(text, q), [text, q]);

  const addSub = (parent: string) => {
    const nid = newSubId();
    commitText((s) => {
      const link = `▤ [[np:${nid}]]`;
      const addLink = (m: string) => m.replace(/\s+$/, "") + (m.trim() ? "\n" : "") + link + "\n";
      return { ...s, md: parent ? s.md : addLink(s.md), pages: [...s.pages.map((p) => (p.id === parent ? { ...p, md: addLink(p.md) } : p)), { id: nid, parentId: parent, title: "", icon: "", md: "" }] };
    });
    go(nid);
    setTimeout(() => document.querySelector<HTMLInputElement>(".td-title")?.focus(), 30);
  };
  const del = (pid: string) => {
    if (confirmDel !== pid) { setConfirmDel(pid); setTimeout(() => setConfirmDel((c) => (c === pid ? null : c)), 3000); return; }
    setConfirmDel(null);
    if (sub === pid || removeSubpages(text, pid).removed.has(sub)) go("");
    commitText((x) => removeSubpages(x, pid).spec);
  };
  const name = text.title || "documento";
  const exportAs = (k: "md" | "html" | "txt" | "print" | "docx") => {
    flushText();
    const t = live() ?? text;
    if (k === "md") downloadText(name, textToMarkdown(t), "text/markdown", ".md");
    else if (k === "txt") downloadText(name, textToPlain(t), "text/plain", ".txt");
    else if (k === "html") downloadText(name, textToHtml(t, look), "text/html", ".html");
    else if (k === "docx") downloadBytes(name, textToDocx(t, look), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".docx");
    else printHtml(textToHtml(t, look));
    setPop(null);
  };
  const importMd = () => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".md,.markdown,.txt,text/markdown,text/plain";
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      const body = (await f.text()).replace(/^---\n[\s\S]*?\n---\n/, "");
      const next = md.trim() ? md.replace(/\s+$/, "") + "\n\n" + body : body;
      flushText();
      setMd(next);
      pb.current?.load(next);
      flushText();
      if (!title.trim()) setTitle(f.name.replace(/\.(md|markdown|txt)$/i, ""));
      setPop(null);
    };
    inp.click();
  };
  const doReplace = () => {
    let n = 0;
    commitText((t) => { const r = replaceAll(t, q, rep); n = r.n; return r.doc; });
    useUI.getState().showToast(n ? `${n} substituição${n > 1 ? "ões" : ""}.` : "Nada encontrado (a substituição diferencia maiúsculas).");
  };
  const crumbs: { id: string; title: string }[] = [];
  for (let c: SubPage | undefined = current ?? undefined, n = 0; c && n < 200; c = text.pages.find((x) => x.id === c!.parentId), n++) crumbs.unshift({ id: c.id, title: c.title || "Sem título" });
  crumbs.unshift({ id: "", title: text.title || "Sem título" });
  const tb = (t: string, ic: ReactNode, label: string) => <Btn ic={ic} label={label} on={caret === t} onClick={() => pb.current?.turnCurrent(caret === t ? "text" : t)} />;
  const ins = (t: string, ic: ReactNode, label: string) => <Btn ic={ic} label={label} onClick={() => pb.current?.insertBlock(t)} />;
  const sideBtn = (k: Exclude<Side, null>, ic: ReactNode, label: string) => <Btn ic={ic} label={label} on={side === k && !focus} onClick={() => { setFocus(false); setSide(side === k ? null : k); }} />;

  return (
    <div className={"td-app" + (focus ? " focus" : "")} data-font={look.font}
      style={{ ["--td-size" as string]: look.size + "px", ["--td-lead" as string]: String(look.leading), ["--td-w" as string]: look.width === "narrow" ? "640px" : look.width === "wide" ? "1000px" : "800px" }}>
      <header className="td-top">
        <Btn ic={I.back} label="Cadernos (Home)" onClick={() => { flushText(); useUI.getState().setNotebooksOpen(true); }} />
        <span className="td-crumbs">{crumbs.map((c, i) => i === crumbs.length - 1 ? <b key={c.id || "m"}>{c.title}</b> : <span key={c.id || "m"}><button onClick={() => go(c.id)}>{c.title}</button><i>/</i></span>)}</span>
        <span className="td-sep" />
        <Btn ic={I.undo} label="Desfazer (Ctrl+Z)" onClick={() => { flushText(); useDoc.getState().undo(); }} />
        <Btn ic={I.redo} label="Refazer (Ctrl+Y)" onClick={() => { flushText(); useDoc.getState().redo(); }} />
        <span className="td-sep" />
        {sideBtn("pages", I.pages, "Páginas")}
        {sideBtn("outline", I.outline, "Estrutura (títulos)")}
        {sideBtn("find", I.find, "Buscar e substituir (Ctrl+F)")}
        {sideBtn("versions", I.history, "Versões")}
        <Btn ic={I.focus} label="Modo foco" on={focus} onClick={() => setFocus(!focus)} />
        <span className="td-pop-wrap">
          <Btn ic={I.look} label="Aparência do texto" on={pop === "look"} onClick={() => setPop(pop === "look" ? null : "look")} />
          {pop === "look" && <LookPop look={look} set={setLook} />}
        </span>
        <span className="td-pop-wrap">
          <Btn ic={I.export} label="Exportar / importar" on={pop === "export"} onClick={() => setPop(pop === "export" ? null : "export")} />
          {pop === "export" && (
            <div className="td-pop td-menu">
              <button onClick={() => exportAs("print")}><b>PDF</b><small>imprimir / salvar como PDF</small></button>
              <button onClick={() => exportAs("docx")}><b>.docx</b><small>editores de texto (títulos, listas, tabelas, imagens)</small></button>
              <button onClick={() => exportAs("html")}><b>.html</b><small>abre no navegador e em editores de texto</small></button>
              <button onClick={() => exportAs("md")}><b>.md</b><small>Markdown (Manager)</small></button>
              <button onClick={() => exportAs("txt")}><b>.txt</b><small>texto puro</small></button>
              <hr />
              <button onClick={() => { void navigator.clipboard?.writeText(md); useUI.getState().showToast("Markdown desta página copiado."); setPop(null); }}><b>⎘</b><small>copiar Markdown da página</small></button>
              <button onClick={importMd}><b>⤒ .md</b><small>trazer para esta página</small></button>
            </div>
          )}
        </span>
        <Btn ic={I.board} label="Ver o quadro deste documento" onClick={() => { flushText(); useTextView.getState().set({ open: false }); }} />
      </header>

      <div className="td-tools" role="toolbar" aria-label="Formatação">
        <select className="td-style" value={/^h[1-4]$/.test(caret) ? caret : "text"} onChange={(e) => pb.current?.turnCurrent(e.target.value)} aria-label="Estilo do parágrafo">
          <option value="text">Texto</option><option value="h1">Título 1</option><option value="h2">Título 2</option><option value="h3">Título 3</option><option value="h4">Título 4</option>
        </select>
        <span className="td-sep" />
        <Btn label="Negrito (Ctrl+B)" onClick={() => pb.current?.fmt("bold")}><b>B</b></Btn>
        <Btn label="Itálico (Ctrl+I)" onClick={() => pb.current?.fmt("italic")}><i style={{ fontFamily: "Georgia, serif" }}>I</i></Btn>
        <Btn label="Sublinhado (Ctrl+U)" onClick={() => pb.current?.fmt("underline")}><u>U</u></Btn>
        <Btn label="Riscado" onClick={() => pb.current?.fmt("strikeThrough")}><s>S</s></Btn>
        <Btn ic={I.code} label="Código no texto" onClick={() => pb.current?.fmt("code")} />
        <span className="td-pop-wrap">
          <Btn ic={I.color} label="Cor do texto e destaque" on={pop === "color"} onClick={() => setPop(pop === "color" ? null : "color")} />
          {pop === "color" && (
            <div className="td-pop td-colors">
              {(["fg", "bg"] as const).map((k) => (
                <div key={k} className="row">
                  <button className="td-sw none" title="Sem cor" onMouseDown={(e) => e.preventDefault()} onClick={() => { pb.current?.paint(k, ""); setPop(null); }} />
                  {COLORS.map(([n, h]) => (
                    <button key={h} className="td-sw" title={`${k === "fg" ? "Texto" : "Destaque"} ${n.toLowerCase()}`} onMouseDown={(e) => e.preventDefault()}
                      style={k === "fg" ? { color: h } : { background: h + "40" }} onClick={() => { pb.current?.paint(k, h); setPop(null); }}>A</button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </span>
        <span className="td-sep" />
        {tb("bul", I.bul, "Lista com marcadores")}
        {tb("num", I.num, "Lista numerada")}
        {tb("todo", I.todo, "Lista de tarefas")}
        {tb("toggle", I.toggle, "Toggle (recolher)")}
        {tb("quote", I.quote, "Citação")}
        {tb("callout", I.callout, "Destaque (callout)")}
        <Btn ic={I.outdent} label="Desrecuar (Shift+Tab)" onClick={() => pb.current?.indentCurrent(-1)} />
        <Btn ic={I.indent} label="Recuar (Tab)" onClick={() => pb.current?.indentCurrent(1)} />
        <span className="td-sep" />
        {ins("tbl", I.table, "Tabela")}
        {ins("img", I.image, "Imagem")}
        {ins("div", I.div, "Divisor")}
        {ins("code", I.code, "Bloco de código")}
        {ins("eq", I.eq, "Equação")}
        {ins("toc", I.toc, "Sumário")}
        {ins("subpg", I.sub, "Subpágina")}
      </div>

      <div className="td-body">
        {!focus && side && (
          <>
          <div className="td-scrim" onClick={() => setSide(null)} aria-hidden="true" />
          <aside className="td-side">
            {side === "pages" && (
              <>
                <div className="td-side-head"><b>Páginas</b><Btn ic={I.plus} label="Nova subpágina dentro da aberta" onClick={() => addSub(sub)} /></div>
                <div className="td-list" onDragOver={(e) => { if (dragRow) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (dragRow) commitText((s) => moveSubpage(s, dragRow, "")); setDragRow(null); }}>
                  {tree.rows.map((r) => (
                    <div key={r.id || "main"} className={"td-row" + ((r.id || "") === sub ? " active" : "")} style={{ ["--depth" as string]: r.depth }}
                      draggable={!!r.id} onDragStart={(e) => { e.dataTransfer.setData("text/plain", "row"); setDragRow(r.id); }} onDragEnd={() => setDragRow(null)}
                      onDragOver={(e) => { if (dragRow && dragRow !== r.id) { e.preventDefault(); e.stopPropagation(); } }}
                      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (dragRow) commitText((s) => moveSubpage(s, dragRow, r.id)); setDragRow(null); }}>
                      <button className="td-open" onClick={() => go(r.id)}><span className="td-ic">{r.icon || "▤"}</span><span>{r.title || "Sem título"}</span>{r.children > 0 && <small>{r.children}</small>}</button>
                      <button className="td-mini" onClick={() => addSub(r.id)} aria-label="Nova subpágina" title="Nova subpágina">＋</button>
                      {r.id && <button className={"td-mini" + (confirmDel === r.id ? " sure" : "")} onClick={() => del(r.id)} aria-label="Excluir página" title={confirmDel === r.id ? "Toque de novo para excluir (com as subpáginas)" : "Excluir"}>{confirmDel === r.id ? "?" : "×"}</button>}
                    </div>
                  ))}
                </div>
              </>
            )}
            {side === "outline" && (
              <>
                <div className="td-side-head"><b>Estrutura</b></div>
                <div className="td-list">
                  {outline.length ? outline.map((h) => (
                    <button key={h.i} className="td-out" style={{ ["--depth" as string]: h.level - 1 }} onClick={() => pb.current?.scrollToBlock(h.i)}>{h.text}</button>
                  )) : <p className="td-empty"><Icon size={28}>{I.outline}</Icon><span>Use Título 1–4 para montar a estrutura.</span></p>}
                </div>
              </>
            )}
            {side === "versions" && (
              <>
                <div className="td-side-head"><b>Versões</b><Btn ic={I.plus} label="Guardar versão agora" onClick={() => { flushText(); commitText((t) => addVersion(t, Date.now(), "Guardada à mão")); useUI.getState().showToast("Versão guardada."); }} /></div>
                <div className="td-list">
                  {[...(text.versions ?? [])].reverse().map((v) => (
                    <div key={v.at} className="td-ver">
                      <div><b>{new Date(v.at).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</b><small>{v.label ?? "Automática"} · {v.words} palavras</small></div>
                      <button className="chip sm" onClick={() => { flushText(); commitText((t) => restoreVersion(t, v.at, Date.now())); go(""); useUI.getState().showToast("Versão restaurada (Ctrl+Z desfaz)."); }}>Restaurar</button>
                      <button className="td-mini" style={{ opacity: 1 }} aria-label="Apagar versão" title="Apagar versão" onClick={() => commitText((t) => removeVersion(t, v.at))}>×</button>
                    </div>
                  ))}
                  {!text.versions?.length && <p className="td-empty"><Icon size={28}>{I.history}</Icon><span>As versões são guardadas sozinhas a cada 10 min de edição e ao sair. Toque em ＋ para guardar agora.</span></p>}
                </div>
              </>
            )}
            {side === "find" && (
              <div className="td-find">
                <div className="td-side-head"><b>Buscar</b></div>
                <input type="search" placeholder="Buscar em todas as páginas" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" />
                <div className="row"><input placeholder="Substituir por" value={rep} onChange={(e) => setRep(e.target.value)} aria-label="Substituir por" /><button className="chip sm" disabled={!q} onClick={doReplace}>Todas</button></div>
                <div className="td-list">
                  {hits.map((h) => (
                    <button key={h.page || "m"} className={"td-hit" + (h.page === sub ? " active" : "")} onClick={() => go(h.page)}>
                      <b>{h.title}</b><small>{h.count}×</small>{h.snippet && <span>{h.snippet}</span>}
                    </button>
                  ))}
                  {q && !hits.length && <p className="td-empty"><span>Nada encontrado.</span></p>}
                </div>
              </div>
            )}
          </aside>
          </>
        )}
        <main className="td-scroll">
          {!current && <div className="td-cover" style={{ background: `linear-gradient(135deg, ${text.color}, ${mix(text.color, 0.45)})` }} />}
          <div className={"td-sheet" + (look.sheet ? " paper" : "")}>
            <div className="td-meta">
              <span className="td-pop-wrap">
                <button className="td-icon" onClick={() => setPop(pop === "icon" ? null : "icon")} title="Ícone da página">{icon || <span className="td-addicon">☺</span>}</button>
                {pop === "icon" && (
                  <div className="td-pop td-emojis">
                    {EMOJIS.map((e) => <button key={e} onClick={() => setIcon(e)}>{e}</button>)}
                    <button className="none" onClick={() => setIcon("")} title="Sem ícone">∅</button>
                  </div>
                )}
              </span>
              {!current && (
                <span className="td-pop-wrap">
                  <button className="td-cover-btn" onClick={() => setPop(pop === "cover" ? null : "cover")} title="Cor da capa" style={{ background: text.color }} />
                  {pop === "cover" && (
                    <div className="td-pop td-covers">
                      {BLOCK_COLORS.map((c) => <button key={c} aria-label={`Capa ${c}`} style={{ background: `linear-gradient(135deg, ${c}, ${mix(c, 0.45)})` }} onClick={() => { commitText((s) => ({ ...s, color: c })); setPop(null); }} />)}
                    </div>
                  )}
                </span>
              )}
            </div>
            <input className="td-title" placeholder="Sem título" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Título"
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); pb.current?.focusStart(); } }} />
            <div className="td-content" ref={host} />
          </div>
        </main>
      </div>

      <footer className="td-status">
        <span title="Palavras nesta página">Página: {pageWords(md).toLocaleString("pt-BR")}</span>
        <span title="Palavras no documento inteiro">{stats.words.toLocaleString("pt-BR")} palavras</span>
        <span>{stats.chars.toLocaleString("pt-BR")} caracteres</span>
        <span title="Tempo de leitura (220 palavras/min)">≈ {stats.minutes} min</span>
        <span>{stats.pages} {stats.pages === 1 ? "página" : "páginas"}</span>
      </footer>
    </div>
  );
}

function LookPop({ look, set }: { look: TextLook; set: (p: Partial<TextLook>) => void }) {
  const seg = <T extends string | boolean>(v: T, opts: [T, ReactNode, string][], on: (x: T) => void) => (
    <div className="seg">{opts.map(([o, l, t]) => <button key={String(o)} className={o === v ? "seg-btn on" : "seg-btn"} title={t} aria-pressed={o === v} onClick={() => on(o)}>{l}</button>)}</div>
  );
  return (
    <div className="td-pop td-look">
      {seg(look.font, [["serif", <span key="s" style={{ fontFamily: "Georgia, serif" }}>Aa</span>, "Serifada"], ["sans", <span key="n" style={{ fontFamily: "system-ui" }}>Aa</span>, "Sem serifa"], ["mono", <span key="m" style={{ fontFamily: "ui-monospace, monospace" }}>Aa</span>, "Monoespaçada"]], (x) => set({ font: x }))}
      <label className="td-range"><span style={{ fontSize: 11 }}>A</span><input type="range" min={14} max={24} step={1} value={look.size} onChange={(e) => set({ size: +e.target.value })} aria-label="Tamanho do texto" /><span style={{ fontSize: 17 }}>A</span></label>
      <label className="td-range"><Icon size={14}><path d="M4 8h16M4 16h16" /></Icon><input type="range" min={1.3} max={2.2} step={0.05} value={look.leading} onChange={(e) => set({ leading: +e.target.value })} aria-label="Entrelinha" /><Icon size={14}><path d="M4 5h16M4 19h16" /></Icon></label>
      {seg(look.width, [["narrow", <WidthIcon key="n" w={8} />, "Coluna estreita"], ["normal", <WidthIcon key="m" w={12} />, "Coluna normal"], ["wide", <WidthIcon key="w" w={16} />, "Coluna larga"]], (x) => set({ width: x }))}
      {seg(look.sheet, [[true, <Icon key="p" size={16}><rect x="5" y="3" width="14" height="18" rx="1.5" /></Icon>, "Folha de papel"], [false, <Icon key="c" size={16}><path d="M5 3v18M19 3v18" /></Icon>, "Contínuo"]], (x) => set({ sheet: x }))}
    </div>
  );
}
const WidthIcon = ({ w }: { w: number }) => <Icon size={16}><path d={`M${12 - w / 2} 7h${w}M${12 - w / 2} 12h${w}M${12 - w / 2} 17h${w * 0.7}`} /></Icon>;
