// Tela inicial (Home) de cadernos: capas com a primeira página de verdade, busca, ordenação, favoritos, cores de capa,
// criar com o papel escolhido, importar/exportar, renomear, duplicar e excluir. Os cadernos ficam no IndexedDB deste
// dispositivo; o caderno aberto é salvo sozinho a cada mudança.
import { PAGE_SIZES } from "../core/pageSize";
import { FormatIcon } from "./PaperPanel";
import { ReactNode, memo, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { PaperSwatch } from "./PaperPanel";
import { DEFAULT_BACKGROUND, HirakuDoc, Page, PaperKind, createDoc, newId, normalizeDoc } from "../core/model";
import { downloadDoc, parseDoc, serializeDoc } from "../core/serialize";
import { useDoc } from "../core/store";
import { useUI } from "../core/ui";
import { pageThumb, safeColor } from "../render/svgThumb";
import { fitActivePage, resetPageCameras } from "../core/pageView";
import { COVER_PATTERNS, COVER_STYLES, Cover, Folder, STUDY_PAPERS, cleanCover, cleanFolders, coverCss, pageFromTemplate } from "../core/notebook";
import { usePageTemplates } from "../core/pageTemplateStore";
import { openNewDocument } from "./NewDocumentDialog";
import { TextPageThumb, useTextDocGallery } from "./TextDocGallery";
import type { TextDoc } from "../core/textDoc";
import { HeroArt, OwlMark } from "./HomeArt";
import { HomeView, greeting, useHome } from "./homeStore";
import { ActivityKind, activeDays, eventText, lastDays, shortAgo } from "../core/activity";
import { AttachInfo, AttachKind, attachmentsOf, cardsOf, dueOf, isBoard, plural } from "../core/homeStats";
import { isDarkTheme, resolveMode, useTheme } from "../core/theme";
import { whenIdle } from "../core/idle";
import { useSaveState } from "../core/autosave";

type Notebook = { id: string; name: string; updatedAt: number; createdAt?: number; color?: string; favorite?: boolean; folder?: string; cover?: Cover; doc: HirakuDoc };
const FOLDERS_KEY = "hm-ideas:folders-v1";
const loadFolders = (): Folder[] => { try { return cleanFolders(JSON.parse(localStorage.getItem(FOLDERS_KEY) || "[]")); } catch { return []; } };
const DB = "hm-ideas-notebooks", STORE = "notebooks", ACTIVE = "hm-ideas:notebooks:active";
export const START_HOME_KEY = "hm-ideas:start-home";

/** Ponte para criar um caderno a partir de um documento pronto (diálogo "Novo documento", 0.18). A Home registra a função
 *  enquanto está montada; sem ela, o documento só é carregado no caderno atual. */
let createFromDoc: ((doc: HirakuDoc, name: string) => Promise<void>) | null = null;
export async function createNotebookFromDoc(doc: HirakuDoc, name: string): Promise<void> {
  if (createFromDoc) return createFromDoc(doc, name);
  useDoc.getState().loadDoc(doc);
  useUI.getState().setNotebookName(name);
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: "id" }); };
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
}
async function all(): Promise<Notebook[]> {
  const db = await openDb();
  try {
    const raw = await new Promise<Notebook[]>((resolve, reject) => { const r = db.transaction(STORE).objectStore(STORE).getAll(); r.onsuccess = () => resolve(r.result as Notebook[]); r.onerror = () => reject(r.error); });
    // Cadernos salvos por versões antigas (sem camadas, campos novos…) passam pela mesma migração do arquivo .hiraku.
    // Sem isso a capa lia `page.layers` indefinido e a tela inicial inteira quebrava (tela vazia).
    const out: Notebook[] = [];
    for (const n of raw) {
      if (!n?.id || !n.doc?.pages?.length) continue;
      try { out.push({ ...n, cover: cleanCover(n.cover), folder: typeof n.folder === "string" ? n.folder : undefined, doc: normalizeDoc(n.doc) }); } catch { /* caderno ilegível: fica de fora em vez de derrubar tudo */ }
    }
    return out;
  }
  finally { db.close(); }
}
async function put(n: Notebook): Promise<void> {
  const db = await openDb();
  try { await new Promise<void>((resolve, reject) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(n); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); }); }
  finally { db.close(); }
}
async function drop(id: string): Promise<void> {
  const db = await openDb();
  try { await new Promise<void>((resolve, reject) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); }); }
  finally { db.close(); }
}

async function readLegacyAutosave(): Promise<HirakuDoc | null> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("hm-ideas"); // sem versão: não briga com a cópia automática (core/autosave.ts)
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    if (!db.objectStoreNames.contains("kv")) return null;
    const raw = await new Promise<string | null>((resolve, reject) => {
      const request = db.transaction("kv").objectStore("kv").get("autosave");
      request.onsuccess = () => resolve(typeof request.result === "string" ? request.result : null);
      request.onerror = () => reject(request.error);
    });
    return raw ? parseDoc(raw) : null;
  } finally { db.close(); }
}

export const COVER_COLORS = ["#6A3FD1", "#E0197D", "#2F5BD3", "#0E8A9B", "#2E9B5F", "#C98612", "#D2453A", "#3D4557"];
const coverOf = (n: Notebook) => n.color ?? COVER_COLORS[Math.abs([...n.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % COVER_COLORS.length];

/** Papéis oferecidos ao criar um caderno. */
const NEW_PAPERS: { kind: PaperKind; bg: string; label: string }[] = [
  { kind: "blank", bg: "#FFFFFF", label: "Liso" },
  { kind: "ruled", bg: "#FFFFFF", label: "Pautado" },
  { kind: "margin", bg: "#FFFFFF", label: "Caderno" },
  { kind: "grid", bg: "#FFFFFF", label: "Quadriculado" },
  { kind: "dots", bg: "#FAF1C7", label: "Pontilhado" },
  { kind: "mm", bg: "#FFFFFF", label: "Milimetrado" },
  { kind: "iso", bg: "#FFFFFF", label: "Isométrico" },
  { kind: "grid", bg: "#1F3B2D", label: "Lousa" },
  { kind: "blank", bg: DEFAULT_BACKGROUND, label: "Quadro branco" },
  ...STUDY_PAPERS,
];

function ago(t: number): string {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "agora mesmo";
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  if (s < 86400 * 7) { const d = Math.round(s / 86400); return d === 1 ? "ontem" : `há ${d} dias`; }
  return new Date(t).toLocaleDateString();
}


/** Capa: papel + conteúdo real da primeira página (ou cor/degradê/padrão com título), com a lombada colorida. */
const CoverArt = memo(function CoverArt({ page, color, cover, title, text }: { page: Page; color: string; cover?: Cover; title: string; text?: TextDoc }) {
  const { paths, viewBox } = useMemo(() => (text ? { paths: [], viewBox: "" } : pageThumb(page)), [page, text]);
  if (text && (!cover || cover.style === "page")) return (
    <div className="nb-cover" style={{ ["--spine" as string]: color }}>
      <div className="nb-paper nb-text"><TextPageThumb text={text} /></div>
      <span className="nb-spine" />
    </div>
  );
  if (cover && cover.style !== "page") return (
    <div className="nb-cover" style={{ ["--spine" as string]: color }}>
      <div className="nb-paper nb-art" style={{ background: coverCss(cover, color) }}>
        {cover.title && <span className="nb-title">{title}</span>}
      </div>
      <span className="nb-spine" />
    </div>
  );
  return (
    <div className="nb-cover" style={{ ["--spine" as string]: color }}>
      <div className="nb-paper">
        <PaperSwatch kind={page.paper} bg={safeColor(page.background, "#FFFFFF")} line={page.lineColor} scale={page.paperScale ?? 1} w={180} h={240} zoom={0.45} slice />
        {paths.length > 0 && (
          <svg className="nb-content" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            {paths.map((p, i) => <path key={i} d={p.d} fill={p.fill} stroke={p.stroke ?? "none"} strokeWidth={p.sw} strokeLinejoin="round" strokeLinecap="round" opacity={p.alpha < 1 ? p.alpha : undefined} />)}
          </svg>
        )}
      </div>
      <span className="nb-spine" />
    </div>
  );
}, (a, b) => a.page === b.page && a.color === b.color && a.cover === b.cover && a.title === b.title);

export function NotebookManager() {
  const opened = useUI((u) => u.notebooksOpen), setOpened = useUI.getState().setNotebooksOpen;
  const [items, setItems] = useState<Notebook[]>([]), [active, setActive] = useState("");
  const [query, setQuery] = useState(""), [renameId, setRenameId] = useState(""), [renameValue, setRenameValue] = useState("");
  const [fmt, setFmt] = useState(() => { try { return localStorage.getItem("hm-ideas:new-format") || "infinite"; } catch { return "infinite"; } });
  useEffect(() => { try { localStorage.setItem("hm-ideas:new-format", fmt); } catch { /* sem armazenamento */ } }, [fmt]);
  const [sort, setSort] = useState<"recent" | "name" | "created">(() => (localStorage.getItem("hm-ideas:home-sort") as "recent") || "recent");
  const [menu, setMenu] = useState<string | null>(null);
  const [folders, setFoldersState] = useState<Folder[]>(loadFolders);
  const [folder, setFolder] = useState<string>(() => localStorage.getItem("hm-ideas:home-folder") || "");
  const [folderEdit, setFolderEdit] = useState<string | null>(null);
  const [coverFor, setCoverFor] = useState<string | null>(null);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const pageTemplates = usePageTemplates((t) => t.list);
  const setFolders = (list: Folder[]) => { setFoldersState(list); try { localStorage.setItem(FOLDERS_KEY, JSON.stringify(list)); } catch { /* sem armazenamento */ } };
  useEffect(() => { try { localStorage.setItem("hm-ideas:home-folder", folder); } catch { /* sem armazenamento */ } }, [folder]);
  const [newOpen, setNewOpen] = useState(false);
  const view = useHome((h) => h.view), setView = useHome.getState().setView;
  const [deleteTarget, setDeleteTarget] = useState<Notebook | null>(null), [ready, setReady] = useState(false);
  const itemsRef = useRef<Notebook[]>([]), activeRef = useRef(""), readyRef = useRef(false), switching = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null), attachRef = useRef<HTMLInputElement>(null);
  const update = (list: Notebook[]) => { itemsRef.current = list; setItems(list); };
  const toast = (m: string) => useUI.getState().showToast(m);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        let list = await all(), id = localStorage.getItem(ACTIVE) || "";
        if (!list.length) {
          const legacy = await readLegacyAutosave().catch(() => null);
          const first: Notebook = { id: newId(), name: "Meu primeiro caderno", updatedAt: Date.now(), createdAt: Date.now(), doc: legacy ?? useDoc.getState().doc };
          await put(first); list = [first]; id = first.id;
        }
        if (!list.some((n) => n.id === id)) id = list[0].id;
        const selected = list.find((n) => n.id === id)!;
        if (cancelled) return;
        update(list); activeRef.current = id; setActive(id); localStorage.setItem(ACTIVE, id);
        switching.current = true; useDoc.getState().loadDoc(parseDoc(serializeDoc(selected.doc))); switching.current = false;
        readyRef.current = true; setReady(true);
        // abre na tela inicial (preferência; padrão: sim)
        if (localStorage.getItem(START_HOME_KEY) !== "0") setOpened(true);
      } catch { if (!cancelled) toast("Não foi possível abrir os cadernos locais."); }
    })();
    return () => { cancelled = true; clearTimeout(timer.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Gravar o caderno (0.34): o documento inteiro vai para o IndexedDB, então isso espera a caneta subir e o navegador ficar
  // ocioso (`whenIdle`); com a Home fechada a lista não re-renderiza a cada traço (só a referência é atualizada).
  const cancelIdle = useRef<(() => void) | null>(null);
  const flushSave = () => {
    clearTimeout(timer.current); cancelIdle.current?.(); cancelIdle.current = null;
    const n = itemsRef.current.find((x) => x.id === activeRef.current);
    if (!n || !dirtyRef.current) return;
    dirtyRef.current = false;
    void put(n).then(() => useSaveState.setState({ state: "saved", at: Date.now() }))
      .catch(() => { useSaveState.setState({ state: "error", at: Date.now() }); toast("Falha ao salvar o caderno."); });
    useHome.getState().record({ kind: "edited", label: n.name });
  };
  const dirtyRef = useRef(false);
  useEffect(() => {
    if (!ready) return;
    const unsub = useDoc.subscribe((s, prev) => {
      if (!readyRef.current || switching.current || s.doc === prev.doc) return;
      const id = activeRef.current, current = itemsRef.current.find((n) => n.id === id);
      if (!current) return;
      const snapshot = { ...current, doc: s.doc, updatedAt: Date.now() };
      const list = itemsRef.current.map((n) => n.id === id ? snapshot : n);
      if (useUI.getState().notebooksOpen) update(list); else itemsRef.current = list;
      dirtyRef.current = true;
      if (useSaveState.getState().state !== "pending") useSaveState.setState({ state: "pending" });
      clearTimeout(timer.current); cancelIdle.current?.();
      timer.current = setTimeout(() => { cancelIdle.current = whenIdle(flushSave); }, 700);
    });
    const hide = () => { if (document.visibilityState === "hidden") flushSave(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", flushSave);
    return () => { unsub(); document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", flushSave); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  // ao abrir a Home, mostra o estado atual (a lista não acompanhava com ela fechada)
  useEffect(() => { if (opened && itemsRef.current !== items) setItems(itemsRef.current); }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps

  // O nome do caderno atual aparece no topo (chip ao lado do botão de páginas).
  useEffect(() => { useUI.getState().setNotebookName(items.find((n) => n.id === active)?.name ?? ""); }, [items, active]);

  useEffect(() => {
    if (!opened) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !renameId && !deleteTarget && !useUI.getState().settingsOpen) { if (menu) setMenu(null); else if (newOpen) setNewOpen(false); else setOpened(false); } };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [opened, renameId, deleteTarget, menu, setOpened, newOpen]);

  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase();
  const sorted = useMemo(() => {
    const fid = folder === "none" || folders.some((f) => f.id === folder) ? folder : "";
    const inFolder = (n: Notebook) => !fid || (fid === "none" ? !n.folder || !folders.some((f) => f.id === n.folder) : n.folder === fid);
    const list = items.filter((n) => norm(n.name).includes(norm(query)) && (query ? true : inFolder(n)));
    if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "pt", { numeric: true }));
    else if (sort === "created") list.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    else list.sort((a, b) => b.updatedAt - a.updatedAt);
    return list;
  }, [items, query, sort, folder, folders]);
  const favorites = sorted.filter((n) => n.favorite);

  const saveCurrent = async () => {
    clearTimeout(timer.current); cancelIdle.current?.(); cancelIdle.current = null; dirtyRef.current = false;
    const n = itemsRef.current.find((x) => x.id === activeRef.current);
    if (n) await put({ ...n, doc: useDoc.getState().doc, updatedAt: Date.now() });
  };
  const switchTo = async (n: Notebook, close = true) => {
    if (n.id !== activeRef.current) {
      try {
        await saveCurrent(); switching.current = true; activeRef.current = n.id; setActive(n.id); localStorage.setItem(ACTIVE, n.id);
        resetPageCameras();
        useDoc.getState().loadDoc(parseDoc(serializeDoc(n.doc))); switching.current = false;
        fitActivePage();
      } catch { switching.current = false; toast("Não foi possível trocar de caderno."); return; }
    }
    if (close) setOpened(false);
  };
  const create = async (paper?: { kind: PaperKind; bg: string; label: string }, fromTemplate?: string, opts?: { fmt?: string; base?: string }) => {
    try {
      await saveCurrent();
      const doc = createDoc();
      const tpl = fromTemplate ? pageTemplates.find((t) => t.id === fromTemplate) : undefined;
      if (tpl) doc.pages = [pageFromTemplate(tpl, "Página 1")];
      const size = PAGE_SIZES.find((f) => f.id === (opts?.fmt ?? fmt))?.size ?? undefined;
      if (paper && !tpl) doc.pages = doc.pages.map((p) => ({ ...p, paper: paper.kind, background: paper.bg }));
      if (size && !tpl) doc.pages = doc.pages.map((p) => ({ ...p, size }));
      const used = new Set(itemsRef.current.map((x) => x.name));
      const base = opts?.base ?? "Caderno";
      let k = itemsRef.current.length + 1;
      while (used.has(`${base} ${k}`)) k++;
      const n: Notebook = { id: newId(), name: `${base} ${k}`, updatedAt: Date.now(), createdAt: Date.now(), color: COVER_COLORS[k % COVER_COLORS.length], ...(folders.some((f) => f.id === folder) ? { folder } : {}), doc };
      await put(n); update([...itemsRef.current, n]); await switchTo(n); setQuery(""); setNewOpen(false);
      useHome.getState().record({ kind: "created", label: n.name });
      toast(`“${n.name}” criado. Toque no nome no topo para voltar aos cadernos.`);
      return n;
    } catch { toast("Não foi possível criar o caderno."); }
  };
  const createDoc2 = async (doc: HirakuDoc, wanted: string) => {
    try {
      await saveCurrent();
      const used = new Set(itemsRef.current.map((x) => x.name));
      const base = wanted.trim().slice(0, 80) || "Sem título";
      let name = base, k = 2;
      while (used.has(name)) name = `${base} (${k++})`;
      const n: Notebook = { id: newId(), name, updatedAt: Date.now(), createdAt: Date.now(), color: COVER_COLORS[itemsRef.current.length % COVER_COLORS.length], ...(folders.some((f) => f.id === folder) ? { folder } : {}), doc: normalizeDoc(doc) };
      await put(n); update([...itemsRef.current, n]); await switchTo(n); setQuery(""); setNewOpen(false);
      useHome.getState().record({ kind: "created", label: n.name });
      toast(`“${n.name}” criado.`);
    } catch { toast("Não foi possível criar o documento."); }
  };
  useEffect(() => { createFromDoc = createDoc2; return () => { createFromDoc = null; }; });
  const patch = async (n: Notebook, p: Partial<Notebook>) => {
    const next = { ...n, ...p };
    try { await put(next); update(itemsRef.current.map((x) => x.id === n.id ? next : x)); } catch { toast("Não foi possível salvar a mudança."); }
  };
  const addFolder = () => {
    const used = new Set(folders.map((f) => f.name));
    let k = folders.length + 1;
    while (used.has(`Pasta ${k}`)) k++;
    const f: Folder = { id: newId(), name: `Pasta ${k}`, color: COVER_COLORS[(k + 2) % COVER_COLORS.length] };
    setFolders([...folders, f]); setFolder(f.id); setFolderEdit(f.id);
  };
  const removeFolder = async (f: Folder) => {
    setFolders(folders.filter((x) => x.id !== f.id));
    if (folder === f.id) setFolder("");
    for (const n of itemsRef.current.filter((x) => x.folder === f.id)) await patch(n, { folder: undefined });
    toast(`Pasta “${f.name}” apagada. Os cadernos dela continuam em “Todos”.`);
  };
  const moveTo = (n: Notebook, id: string | undefined) => {
    void patch(n, { folder: id });
    const f = folders.find((x) => x.id === id);
    toast(f ? `“${n.name}” foi para “${f.name}”.` : `“${n.name}” saiu da pasta.`);
  };
  const duplicate = async (n: Notebook) => {
    try { const copy: Notebook = { ...n, id: newId(), name: `${n.name} (cópia)`, updatedAt: Date.now(), createdAt: Date.now(), favorite: false, doc: parseDoc(serializeDoc(n.doc)) }; await put(copy); update([...itemsRef.current, copy]); }
    catch { toast("Não foi possível duplicar o caderno."); }
  };
  const rename = async (n: Notebook) => {
    const name = renameValue.trim().slice(0, 80);
    if (!name) { toast("Digite um nome para o caderno."); return; }
    await patch(n, { name, updatedAt: Date.now() });
    setRenameId("");
  };
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const doc = parseDoc(await file.text());
      const n: Notebook = { id: newId(), name: file.name.replace(/\.hiraku$/i, "").slice(0, 80) || "Importado", updatedAt: Date.now(), createdAt: Date.now(), doc };
      await put(n); update([...itemsRef.current, n]);
      useHome.getState().record({ kind: "imported", label: n.name });
      toast(`“${n.name}” importado.`);
    } catch (err) { toast(err instanceof Error ? err.message : "Não foi possível importar."); }
  };
  const confirmDelete = async () => {
    if (!deleteTarget || itemsRef.current.length < 2) return;
    const target = deleteTarget;
    try {
      if (target.id === activeRef.current) await saveCurrent();
      await drop(target.id); useHome.getState().record({ kind: "deleted", label: target.name }); const next = itemsRef.current.filter((n) => n.id !== target.id); update(next); setDeleteTarget(null);
      if (target.id === activeRef.current) await switchTo(next[0], false);
    } catch { toast("Não foi possível excluir o caderno."); }
  };

  // ----- Home 0.33: números, fichas, anexos e ações rápidas -----
  const theme = useTheme();
  const dark = isDarkTheme(resolveMode(theme.mode, typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches), theme.custom);
  const userName = useHome((h) => h.name), log = useHome((h) => h.log);
  const [nameEdit, setNameEdit] = useState(false);
  const [attachFilter, setAttachFilter] = useState<"all" | AttachKind>("all");
  const cardsBy = useMemo(() => (opened ? new Map(items.map((n) => [n.id, cardsOf(n.doc)])) : null), [items, opened]);
  const attachList = useMemo(() => (opened && view === "anexos" ? items.flatMap((n) => attachmentsOf(n.doc).map((a) => ({ n, a }))) : []), [items, opened, view]);
  const boards = useMemo(() => sorted.filter((n) => isBoard(n.doc)), [sorted]);

  if (!ready) return null;
  const current = items.find((n) => n.id === active);
  const now = Date.now();

  /** Caderno onde entram fichas e anexos: o aberto (se não for só texto) ou o board mais recente; sem nenhum, cria um. */
  const drawTarget = async (): Promise<Notebook | undefined> => {
    if (current && current.doc.meta?.kind !== "text") return current;
    const other = [...itemsRef.current].sort((a, b) => b.updatedAt - a.updatedAt).find((n) => n.doc.meta?.kind !== "text");
    return other ?? await create(NEW_PAPERS[NEW_PAPERS.length - 1 - STUDY_PAPERS.length], undefined, { fmt: "infinite", base: "Board" });
  };
  const newBoard = () => void create(NEW_PAPERS.find((p) => p.label === "Quadro branco"), undefined, { fmt: "infinite", base: "Board" });
  const newCard = async () => {
    const n = await drawTarget();
    if (!n) return;
    await switchTo(n);
    const { insertBlock } = await import("./BlockGallery");
    insertBlock("flashcard", undefined, true);
    toast(`Ficha nova em “${n.name}”. Escreva a frente e o verso.`);
  };
  const attachFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files];
    const n = await drawTarget();
    if (!n) return;
    await switchTo(n);
    const { addAttachmentFile, worldPoint } = await import("./clipboard");
    const at = worldPoint();
    let ok = 0;
    for (let i = 0; i < list.length; i++) if (await addAttachmentFile(list[i], { x: at.x + i * 40, y: at.y + i * 40 })) ok++;
    if (ok) useHome.getState().record({ kind: "attached", label: n.name });
  };
  const review = async (n: Notebook) => {
    await switchTo(n);
    const { useStudy } = await import("./Study");
    useStudy.getState().set({ reviewOpen: true });
  };
  const openAttachment = async (n: Notebook, a: AttachInfo) => {
    await switchTo(n);
    const { goToElement } = await import("./Pages");
    goToElement(a.pageId, a.id);
  };
  const totalCards = cardsBy ? [...cardsBy.values()].reduce((s, c) => s + c.length, 0) : 0;
  const totalDue = cardsBy ? [...cardsBy.values()].reduce((s, c) => s + dueOf(c, now), 0) : 0;
  const days = lastDays(log, now, 18), peak = Math.max(1, ...days.map((d) => d.count));

  const card = (n: Notebook) => (
    <article className={n.id === active ? "nb-card active" : "nb-card"} key={n.id} draggable={!renameId}
      onDragStart={(e) => { e.dataTransfer.setData("text/x-hm-notebook", n.id); e.dataTransfer.effectAllowed = "move"; }}>
      <button className="nb-open" onClick={() => void switchTo(n)} aria-label={`Abrir ${n.name}`}>
        <CoverArt page={n.doc.pages[0]} color={coverOf(n)} cover={n.cover} title={n.name} text={n.doc.meta?.kind === "text" ? n.doc.text : undefined} />
      </button>
      <div className="nb-info">
        {renameId === n.id ? (
          <input className="rename" value={renameValue} autoFocus onChange={(e) => setRenameValue(e.target.value)} onBlur={() => void rename(n)}
            onKeyDown={(e) => { if (e.key === "Enter") void rename(n); if (e.key === "Escape") setRenameId(""); }} />
        ) : (
          <b title={n.name} onDoubleClick={() => { setRenameId(n.id); setRenameValue(n.name); }}>{n.name}</b>
        )}
        <small>{n.id === active && <i className="nb-open-dot" title="Aberto agora" />}{n.doc.meta?.kind === "text" ? "Texto" : isBoard(n.doc) ? "Board" : `${n.doc.pages.length} pág.`} · {ago(n.updatedAt)}</small>
      </div>
      <button className={n.favorite ? "nb-star on" : "nb-star"} onClick={() => void patch(n, { favorite: !n.favorite })} aria-label={n.favorite ? "Tirar dos favoritos" : "Favoritar"} title={n.favorite ? "Tirar dos favoritos" : "Favoritar"}>
        <Icon size={18}>{I.star}</Icon>
      </button>
      <div className="nb-more">
        <button className="nb-dots" onClick={() => setMenu(menu === n.id ? null : n.id)} aria-label="Mais ações" aria-expanded={menu === n.id}>
          <Icon size={18}><circle cx="5.5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18.5" cy="12" r="1.2" /></Icon>
        </button>
        {menu === n.id && (
          <div className="menu nb-menu" role="menu" onClick={() => setMenu(null)}>
            <button role="menuitem" onClick={() => { setRenameId(n.id); setRenameValue(n.name); }}>Renomear</button>
            <button role="menuitem" onClick={() => void duplicate(n)}>Duplicar</button>
            <button role="menuitem" onClick={() => downloadDoc(n.doc, n.name.replace(/[^\w\- À-ú]/g, "").trim() || "caderno")}>Exportar .hiraku</button>
            <button role="menuitem" onClick={(e) => { e.stopPropagation(); setCoverFor(coverFor === n.id ? null : n.id); }}>Capa…</button>
            {coverFor === n.id && (
              <div className="nb-cover-ed" onClick={(e) => e.stopPropagation()}>
                <div className="seg small" role="radiogroup" aria-label="Estilo da capa">
                  {COVER_STYLES.map((c) => <button key={c.id} role="radio" aria-checked={(n.cover?.style ?? "page") === c.id} className={(n.cover?.style ?? "page") === c.id ? "on" : ""} onClick={() => void patch(n, { cover: { ...n.cover, style: c.id, title: c.id === "page" ? undefined : n.cover?.title ?? true } })}>{c.label}</button>)}
                </div>
                {n.cover?.style === "pattern" && (
                  <div className="nb-patterns">
                    {COVER_PATTERNS.map((pt) => <button key={pt.id} className={(n.cover?.pattern ?? "dots") === pt.id ? "nb-pat on" : "nb-pat"} style={{ background: coverCss({ style: "pattern", pattern: pt.id }, coverOf(n)) }} aria-label={pt.label} title={pt.label} onClick={() => void patch(n, { cover: { ...n.cover!, pattern: pt.id } })} />)}
                  </div>
                )}
                {n.cover && n.cover.style !== "page" && (
                  <label className="nb-check"><input type="checkbox" checked={!!n.cover.title} onChange={(e) => void patch(n, { cover: { ...n.cover!, title: e.target.checked || undefined } })} /> Título na capa</label>
                )}
              </div>
            )}
            {folders.length > 0 && (
              <div className="nb-folders-menu" onClick={(e) => e.stopPropagation()}>
                <small>Mover para</small>
                {n.folder && <button role="menuitem" onClick={() => { moveTo(n, undefined); setMenu(null); }}>Sem pasta</button>}
                {folders.filter((f) => f.id !== n.folder).map((f) => <button key={f.id} role="menuitem" onClick={() => { moveTo(n, f.id); setMenu(null); }}><span className="dot" style={{ background: f.color }} />{f.name}</button>)}
              </div>
            )}
            <div className="nb-colors" onClick={(e) => e.stopPropagation()}>
              {COVER_COLORS.map((c) => <button key={c} className={coverOf(n) === c ? "swatch on" : "swatch"} style={{ background: c }} aria-label={`Capa ${c}`} onClick={() => { void patch(n, { color: c }); setMenu(null); }} />)}
            </div>
            <button role="menuitem" className="danger" disabled={items.length < 2} onClick={() => setDeleteTarget(n)}>Excluir…</button>
          </div>
        )}
      </div>
    </article>
  );

  const addTile = (label: string, onClick: () => void) => (
    <button className="hm-add-tile" onClick={onClick}><Icon size={30}><path d="M12 5v14M5 12h14" /></Icon><span>{label}</span></button>
  );
  const sortSeg = (
    <div className="seg small" role="tablist" aria-label="Ordenar">
      {([["recent", "Recentes"], ["name", "Nome"], ["created", "Criação"]] as const).map(([v, l]) => (
        <button key={v} role="tab" aria-selected={sort === v} className={sort === v ? "on" : ""} onClick={() => { setSort(v); localStorage.setItem("hm-ideas:home-sort", v); }}>{l}</button>
      ))}
    </div>
  );
  const empty = (title: string, text: string, action?: ReactNode) => (
    <div className="hm-empty"><OwlMark size={84} /><b>{title}</b><p>{text}</p>{action}</div>
  );

  const folderNav = (
    <nav className="nb-folders" aria-label="Pastas">
      {([["", "Todos", items.length], ["none", "Sem pasta", items.filter((n) => !n.folder || !folders.some((f) => f.id === n.folder)).length]] as const).map(([id, label, count]) => (
        <button key={id || "all"} className={folder === id ? "nb-folder on" : "nb-folder"} onClick={() => setFolder(id)}>{label} <small>{count}</small></button>
      ))}
      {folders.map((f) => (
        <div key={f.id} className={["nb-folder", folder === f.id && "on", dropFolder === f.id && "drop"].filter(Boolean).join(" ")}
          onDragOver={(e) => { if (e.dataTransfer.types.includes("text/x-hm-notebook")) { e.preventDefault(); setDropFolder(f.id); } }}
          onDragLeave={() => setDropFolder(null)}
          onDrop={(e) => { e.preventDefault(); setDropFolder(null); const n = items.find((x) => x.id === e.dataTransfer.getData("text/x-hm-notebook")); if (n) moveTo(n, f.id); }}>
          {folderEdit === f.id ? (
            <input className="rename" autoFocus defaultValue={f.name} maxLength={40} aria-label="Nome da pasta" onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v) setFolders(folders.map((x) => x.id === f.id ? { ...x, name: v } : x)); setFolderEdit(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setFolderEdit(null); }} />
          ) : (
            <button className="nb-folder-btn" onClick={() => setFolder(f.id)} onDoubleClick={() => setFolderEdit(f.id)} title="Duplo clique renomeia · arraste cadernos para cá">
              <span className="dot" style={{ background: f.color }} />{f.name} <small>{items.filter((n) => n.folder === f.id).length}</small>
            </button>
          )}
          {folder === f.id && folderEdit !== f.id && <>
            <button className="nb-folder-x" onClick={() => setFolderEdit(f.id)} aria-label={`Renomear pasta ${f.name}`} title="Renomear"><Icon size={14}><path d="M4 20l4-1 11-11a2.1 2.1 0 00-3-3L5 16l-1 4z" /></Icon></button>
            <button className="nb-folder-x" onClick={() => void removeFolder(f)} aria-label={`Apagar pasta ${f.name}`} title="Apagar pasta (os cadernos ficam)"><Icon size={14}><path d="M6 6l12 12M18 6L6 18" /></Icon></button>
          </>}
        </div>
      ))}
      <button className="nb-folder add" onClick={addFolder} title="Nova pasta"><Icon size={16}><path d="M12 5v14M5 12h14" /></Icon> Pasta</button>
    </nav>
  );

  let body: ReactNode;
  if (query) {
    body = (
      <section>
        <div className="hm-sec-head"><h2>Resultados para “{query}” <small>{sorted.length}</small></h2>{sortSeg}</div>
        {sorted.length ? <div className="nb-grid">{sorted.map(card)}</div> : empty("Nada encontrado", "Tente outra palavra ou limpe a busca.")}
      </section>
    );
  } else if (view === "cadernos") {
    body = <>
      <div className="hm-page-head"><div><h1>Meus cadernos</h1><p>{plural(items.length, "caderno", "cadernos")} neste dispositivo.</p></div>
        <button className="btn primary hm-cta" onClick={() => setNewOpen(true)}><Icon size={18}><path d="M12 5v14M5 12h14" /></Icon>Novo caderno</button></div>
      {folderNav}
      {favorites.length > 0 && <section><h2>Favoritos</h2><div className="nb-grid">{favorites.map(card)}</div></section>}
      <section>
        <div className="hm-sec-head"><h2>{folder === "" ? "Todos" : folder === "none" ? "Sem pasta" : folders.find((f) => f.id === folder)?.name ?? "Pasta"} <small>{sorted.length}</small></h2>{sortSeg}</div>
        <div className="nb-grid">{sorted.map(card)}{addTile("Novo caderno", () => setNewOpen(true))}</div>
      </section>
    </>;
  } else if (view === "boards") {
    body = <>
      <div className="hm-page-head"><div><h1>Boards</h1><p>Quadros sem bordas para mapas, diagramas e ideias soltas.</p></div>
        <button className="btn primary hm-cta" onClick={newBoard}><Icon size={18}><path d="M12 5v14M5 12h14" /></Icon>Novo board</button></div>
      <section>
        <div className="hm-sec-head"><h2>Seus boards <small>{boards.length}</small></h2>{sortSeg}</div>
        <div className="nb-grid">{boards.map(card)}{addTile("Novo board", newBoard)}</div>
      </section>
    </>;
  } else if (view === "fichas") {
    const decks = items.map((n) => ({ n, cards: cardsBy?.get(n.id) ?? [] })).filter((d) => d.cards.length).sort((a, b) => dueOf(b.cards, now) - dueOf(a.cards, now) || b.n.updatedAt - a.n.updatedAt);
    body = <>
      <div className="hm-page-head"><div><h1>Minhas fichas</h1><p>{plural(totalCards, "ficha", "fichas")} · {plural(totalDue, "para revisar agora", "para revisar agora")}</p></div>
        <button className="btn primary hm-cta" onClick={() => void newCard()}><Icon size={18}><path d="M12 5v14M5 12h14" /></Icon>Nova ficha</button></div>
      {decks.length ? (
        <div className="hm-decks">
          {decks.map(({ n, cards }) => {
            const due = dueOf(cards, now);
            return (
              <article className="hm-deck" key={n.id} style={{ ["--spine" as string]: coverOf(n) }}>
                <div className="hm-deck-stack" aria-hidden="true"><span /><span /><span>{cards[0].front || "…"}</span></div>
                <div className="hm-deck-info">
                  <b>{n.name}</b>
                  <small>{plural(cards.length, "ficha", "fichas")}{due ? ` · ${due} para revisar` : " · em dia"}</small>
                  <div className="hm-deck-fronts">{cards.slice(0, 4).map((c) => <span key={c.id} title={c.back}>{c.front || "(sem frente)"}</span>)}</div>
                </div>
                <div className="hm-deck-actions">
                  <button className="btn primary" disabled={!due} onClick={() => void review(n)}>{due ? `Revisar ${due}` : "Em dia"}</button>
                  <button className="btn" onClick={() => void switchTo(n)}>Abrir</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : empty("Nenhuma ficha ainda", "Fichas têm frente e verso e voltam para revisão no tempo certo (repetição espaçada).", <button className="btn primary" onClick={() => void newCard()}>Criar a primeira ficha</button>)}
    </>;
  } else if (view === "anexos") {
    const shown = attachFilter === "all" ? attachList : attachList.filter(({ a }) => a.kind === attachFilter || (attachFilter === "link" && a.kind === "video"));
    body = <>
      <div className="hm-page-head"><div><h1>Anexos</h1><p>Imagens, PDFs, arquivos e links de todos os cadernos.</p></div>
        <button className="btn primary hm-cta" onClick={() => attachRef.current?.click()}><Icon size={18}>{I.clip}</Icon>Adicionar anexo</button></div>
      <div className="seg small hm-filter" role="radiogroup" aria-label="Tipo de anexo">
        {([["all", "Todos"], ["image", "Imagens"], ["pdf", "PDFs"], ["file", "Arquivos"], ["link", "Links e vídeos"]] as const).map(([v, l]) => (
          <button key={v} role="radio" aria-checked={attachFilter === v} className={attachFilter === v ? "on" : ""} onClick={() => setAttachFilter(v)}>{l}</button>
        ))}
      </div>
      {shown.length ? (
        <div className="hm-attach-grid">
          {shown.map(({ n, a }) => (
            <button key={n.id + a.id} className="hm-attach" onClick={() => void openAttachment(n, a)} title={`Abrir em “${n.name}” · ${a.pageName}`}>
              <span className={`hm-attach-art k-${a.kind}`}>{a.src ? <img src={a.src} alt="" loading="lazy" decoding="async" /> : <Icon size={34}>{ATTACH_ICON[a.kind]}</Icon>}</span>
              <b>{a.title}</b><small>{n.name}</small>
            </button>
          ))}
        </div>
      ) : empty(attachList.length ? "Nada deste tipo" : "Nenhum anexo ainda", "Cole, arraste ou adicione imagens, PDFs e arquivos: eles ficam guardados dentro do caderno.", <button className="btn primary" onClick={() => attachRef.current?.click()}>Adicionar anexo</button>)}
    </>;
  } else {
    const recent = [...items].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
    body = <>
      <section className="hm-hero">
        <HeroArt />
        <div className="hm-hello">
          {nameEdit ? (
            <input className="hm-name-input" autoFocus defaultValue={userName} maxLength={40} placeholder="Seu nome" aria-label="Seu nome"
              onBlur={(e) => { useHome.getState().setName(e.currentTarget.value); setNameEdit(false); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setNameEdit(false); }} />
          ) : (
            <h1>{userName ? <>Olá, <button className="hm-name" onClick={() => setNameEdit(true)} title="Mudar o nome">{userName}</button>!</> : <>{greeting()}! <button className="hm-name-add" onClick={() => setNameEdit(true)}>Como devo te chamar?</button></>}</h1>
          )}
          <p>Que tal organizar suas ideias hoje?</p>
          <i className="hm-swoosh" aria-hidden="true" />
        </div>
      </section>
      <div className="hm-layout">
        <div className="hm-col">
          <section>
            <h2 className="hm-h2"><Icon size={20}>{I.bolt}</Icon>Ações rápidas</h2>
            <div className="hm-quick">
              {([
                ["c-violet", I.book, "Novo caderno", "Comece algo novo", () => setNewOpen(true)],
                ["c-rose", I.card, "Nova ficha", "Estude melhor", () => void newCard()],
                ["c-blue", I.grid, "Novo board", "Organize suas ideias", newBoard],
                ["c-green", I.clip, "Adicionar anexo", "Imagens, PDFs e mais", () => attachRef.current?.click()],
              ] as const).map(([c, icon, title, sub, run]) => (
                <button key={title} className={`hm-qa ${c}`} onClick={run}>
                  <span className="hm-qa-ic"><Icon size={24}>{icon}</Icon></span>
                  <span className="hm-qa-t"><b>{title}</b><small>{sub}</small></span>
                  <Icon size={18}><path d="M5 12h13M13 6l6 6-6 6" /></Icon>
                </button>
              ))}
            </div>
          </section>
          <section>
            <div className="hm-sec-head">
              <h2 className="hm-h2"><Icon size={20}>{I.book}</Icon>Seus cadernos</h2>
              <button className="hm-link" onClick={() => setView("cadernos")}>Ver todos <Icon size={16}><path d="M5 12h13M13 6l6 6-6 6" /></Icon></button>
            </div>
            <div className="hm-shelf">{recent.map(card)}{addTile("Novo caderno", () => setNewOpen(true))}</div>
          </section>
        </div>
        <aside className="hm-side-col">
          <section className="hm-panel">
            <h3><Icon size={18}><path d="M5 20V11M10 20V5M15 20v-7M20 20V9" /></Icon>Suas estatísticas</h3>
            <ul className="hm-stats">
              {([["c-violet", I.book, items.length, items.length === 1 ? "Caderno" : "Cadernos", "cadernos"], ["c-rose", I.card, totalCards, totalCards === 1 ? "Ficha" : "Fichas", "fichas"], ["c-green", I.grid, items.filter((n) => isBoard(n.doc)).length, "Boards", "boards"]] as const).map(([c, icon, n, l, v]) => (
                <li key={l}><button className={`hm-stat ${c}`} onClick={() => setView(v)}><span className="hm-qa-ic"><Icon size={22}>{icon}</Icon></span><span><b>{n}</b><small>{l}</small></span></button></li>
              ))}
            </ul>
            <div className="hm-days">
              <div className="hm-days-head"><span><Icon size={18}><path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z" /></Icon>Dias ativos</span><b>{activeDays(log)}</b></div>
              <div className="hm-bars" role="img" aria-label={`Atividade dos últimos ${days.length} dias`}>
                {days.map((d) => <i key={d.day} style={{ height: `${d.count ? 14 + (d.count / peak) * 86 : 6}%` }} className={d.count ? "on" : ""} title={`${d.day.split("-").reverse().join("/")}: ${d.count ? plural(d.count, "edição", "edições") : "nada"}`} />)}
              </div>
            </div>
          </section>
          <section className="hm-panel">
            <h3><Icon size={18}><path d="M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4M12 8v4l3 2" /></Icon>Atividade recente</h3>
            {log.events.length ? (
              <ul className="hm-activity">
                {log.events.slice(0, 5).map((e) => (
                  <li key={e.t + e.label + e.kind}>
                    <span className={`hm-act-ic ${ACT_COLOR[e.kind]}`}><Icon size={18}>{ACT_ICON[e.kind]}</Icon></span>
                    <span>{eventText(e)}</span><small>{shortAgo(e.t, now)}</small>
                  </li>
                ))}
              </ul>
            ) : <p className="hm-muted">O que você criar e editar aparece aqui.</p>}
          </section>
        </aside>
      </div>
    </>;
  }

  return <>
    {opened && (
      <div className="home hm2" role="dialog" aria-modal="true" aria-label="Tela inicial" onPointerDown={(e) => { if (menu && !(e.target as HTMLElement).closest(".nb-more")) setMenu(null); }}>
        <aside className="hm-side">
          <div className="hm-logo"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={52} height={52} /><strong>HM Ideas</strong></div>
          <nav className="hm-nav" aria-label="Seções">
            {NAV.map(([id, label, short, icon]) => (
              <button key={id} className={view === id && !query ? "on" : ""} aria-current={view === id && !query ? "page" : undefined} onClick={() => { setView(id); setQuery(""); }}>
                <Icon size={22}>{icon}</Icon><span className="l">{label}</span><span className="s">{short}</span>
              </button>
            ))}
            <button className="hm-nav-cfg" onClick={() => useUI.getState().setSettingsOpen(true)}><Icon size={22}>{I.gear}</Icon><span className="l">Configurações</span><span className="s">Ajustes</span></button>
          </nav>
          <div className="hm-side-foot"><OwlMark size={78} /><p>Grandes ideias<br />começam aqui.</p></div>
          <button className="hm-mode" role="switch" aria-checked={dark} aria-label="Modo escuro" title="Modo escuro" onClick={() => theme.setMode(dark ? "light" : "dark")}>
            <Icon size={20}><path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" /></Icon><span className={dark ? "switch on" : "switch"} aria-hidden="true"><i /></span>
          </button>
        </aside>
        <div className="hm-main">
          <header className="hm-top">
            <label className="hm-search"><Icon size={20}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></Icon>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar cadernos…" aria-label="Buscar cadernos" /></label>
            <button className="btn hm-btn" onClick={() => fileRef.current?.click()} title="Importar arquivo .hiraku"><Icon size={20}><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14" /></Icon><span className="lbl">Importar</span></button>
            <button className="btn hm-btn hm-icon-btn" onClick={() => theme.setMode(dark ? "light" : "dark")} aria-label={dark ? "Usar tema claro" : "Usar tema escuro"} title={dark ? "Tema claro" : "Tema escuro"}>
              <Icon size={20}>{dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></> : <path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z" />}</Icon>
            </button>
            <button className="btn hm-btn hm-icon-btn hm-top-cfg" onClick={() => useUI.getState().setSettingsOpen(true)} aria-label="Configurações" title="Configurações"><Icon size={20}>{I.gear}</Icon></button>
            {current && <button className="btn primary hm-cta hm-continue" onClick={() => setOpened(false)} title="Voltar ao caderno aberto (Esc)"><span>Continuar “{current.name.length > 22 ? current.name.slice(0, 21) + "…" : current.name}”</span><Icon size={18}><path d="M5 12h13M13 6l6 6-6 6" /></Icon></button>}
            <input ref={fileRef} type="file" accept=".hiraku,application/json" hidden onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={attachRef} type="file" multiple hidden onChange={(e) => { void attachFiles(e.target.files); e.target.value = ""; }} />
          </header>
          <div className="hm-scroll">{body}</div>
        </div>
        {newOpen && (
          <div className="hm-sheet-back" onPointerDown={(e) => { if (e.target === e.currentTarget) setNewOpen(false); }}>
            <section className="hm-sheet" role="dialog" aria-modal="true" aria-label="Novo caderno">
              <header><h2>Novo caderno</h2><button className="btn sm" onClick={() => setNewOpen(false)} aria-label="Fechar" title="Fechar (Esc)"><Icon><path d="M6 6l12 12M18 6L6 18" /></Icon></button></header>
              <div className="hm-sheet-label">Formato</div>
              <div className="seg fmt-seg" role="radiogroup" aria-label="Formato do caderno">
                {PAGE_SIZES.map((f) => (
                  <button key={f.id} role="radio" aria-checked={fmt === f.id} className={fmt === f.id ? "on" : ""} onClick={() => setFmt(f.id)} title={f.size ? "Caderno com páginas de tamanho fixo" : "Quadro sem bordas"}>
                    <FormatIcon size={f.size} />{f.label}
                  </button>
                ))}
              </div>
              <div className="hm-sheet-label">Papel</div>
              <div className="hm-papers">
                {NEW_PAPERS.map((p) => (
                  <button key={p.label} className="nb-newcard" onClick={() => void create(p)} title={`Criar caderno ${p.label.toLowerCase()}`}>
                    <PaperSwatch kind={p.kind} bg={p.bg} w={96} h={124} zoom={0.4} />
                    <span>{p.label}</span>
                  </button>
                ))}
                {pageTemplates.slice(0, 6).map((t) => (
                  <button key={t.id} className="nb-newcard mine" onClick={() => void create(undefined, t.id)} title={`Criar caderno com o seu modelo “${t.name}”`}>
                    <PaperSwatch kind={t.page.paper} bg={safeColor(t.page.background, "#FFFFFF")} w={96} h={124} zoom={0.4} />
                    <span>{t.name}</span>
                  </button>
                ))}
              </div>
              <div className="hm-sheet-label">Outros</div>
              <div className="hm-sheet-more">
                <button className="nb-create-btn" onClick={() => { setNewOpen(false); useTextDocGallery.getState().set(true); }} title="Documento só de texto, com páginas e subpáginas (Alt+Shift+N)">
                  <Icon size={20}><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h7M9 16h5" /></Icon><span>Documento de texto</span>
                </button>
                <button className="nb-create-btn" onClick={() => { setNewOpen(false); openNewDocument(); }} title="Tamanho, resolução, unidade e fundo (Ctrl+N)">
                  <Icon size={20}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9h3M4 14h3M9 4v3M14 4v3" /></Icon><span>Tamanho livre</span>
                </button>
                <button className="nb-create-btn" onClick={() => { void create(NEW_PAPERS.find((p) => p.label === "Quadro branco")).then(() => useUI.getState().setTemplatesOpen(true)); }} title="Criar um caderno e escolher um modelo pronto">
                  <Icon size={20}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></Icon><span>De um modelo…</span>
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    )}
    {deleteTarget && <div className="notebook-confirm-backdrop"><section className="notebook-confirm" role="alertdialog" aria-modal="true"><strong>Excluir “{deleteTarget.name}”?</strong><p>O caderno e todas as páginas dele serão apagados deste dispositivo. Esta ação não pode ser desfeita.</p><div><button className="btn" onClick={() => setDeleteTarget(null)}>Cancelar</button><button className="btn danger" onClick={() => void confirmDelete()}>Excluir caderno</button></div></section></div>}
  </>;
}

const I = {
  star: <path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />,
  home: <><path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 01-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 014 19.5z" /></>,
  book: <><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" /><path d="M12 6.5V20" /></>,
  card: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10.5h18M7 15h4" /><path d="M6 6V4.5h12" opacity="0.6" /></>,
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" /></>,
  clip: <path d="M20 11.5l-8.2 8.2a5 5 0 01-7.1-7.1l8.5-8.5a3.4 3.4 0 014.8 4.8l-8.4 8.4a1.7 1.7 0 01-2.4-2.4l7.7-7.7" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></>,
  bolt: <path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z" />,
};
const NAV: [HomeView, string, string, ReactNode][] = [
  ["inicio", "Início", "Início", I.home], ["cadernos", "Meus Cadernos", "Cadernos", I.book], ["fichas", "Minhas Fichas", "Fichas", I.card],
  ["boards", "Boards", "Boards", I.grid], ["anexos", "Anexos", "Anexos", I.clip],
];
const ATTACH_ICON: Record<AttachKind, ReactNode> = {
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M4 18l5-5 4 4 3-3 4 4" /></>,
  pdf: <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4" /><path d="M8.5 16.5v-4h1.3a1.3 1.3 0 010 2.6H8.5M13 12.5v4h1a2 2 0 000-4z" /></>,
  file: <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4" /></>,
  video: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M10 9.5v5l4.5-2.5z" /></>,
  link: <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />,
};
const ACT_ICON: Record<ActivityKind, ReactNode> = { created: I.book, imported: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14" />, edited: <path d="M4 20l4-1 11-11a2.1 2.1 0 00-3-3L5 16l-1 4z" />, studied: I.card, attached: I.clip, deleted: <path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /> };
const ACT_COLOR: Record<ActivityKind, string> = { created: "c-violet", imported: "c-blue", edited: "c-violet", studied: "c-rose", attached: "c-green", deleted: "c-rose" };
