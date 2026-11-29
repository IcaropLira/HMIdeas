// Documento de texto (0.23): estado da vista (fora do desfazer) e gravação no documento com passos de desfazer agrupados.
import { create } from "zustand";
import { createDoc, type HirakuDoc } from "../core/model";
import { useDoc } from "../core/store";
import { makeTextDoc, type TextDoc, type TextTemplate } from "../core/textDoc";
import { createNotebookFromDoc } from "./NotebookManager";

interface TextView {
  /** Mostrando o editor de texto (false = o quadro do mesmo documento). */
  open: boolean;
  /** Página aberta: "" = principal. */
  sub: string;
  set: (p: Partial<Omit<TextView, "set">>) => void;
}
export const useTextView = create<TextView>((set) => ({ open: false, sub: "", set: (p) => set(p) }));

export const isTextDoc = (d: HirakuDoc) => d.meta?.kind === "text" && !!d.text;

// Digitar não pode encher o histórico: as mudanças vão ao vivo e viram UM passo depois de uma pausa (ou ao trocar de página).
let base: HirakuDoc | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const PAUSE = 900;

export function updateText(fn: (t: TextDoc) => TextDoc) {
  const { doc } = useDoc.getState();
  if (!doc.text) return;
  const next = fn(doc.text);
  if (next === doc.text) return;
  if (!base) base = doc;
  useDoc.setState({ doc: { ...doc, text: next } });
  clearTimeout(timer);
  timer = setTimeout(flushText, PAUSE);
}
/** Fecha o passo de desfazer pendente (antes de desfazer, trocar de página, exportar…). */
export function flushText() {
  clearTimeout(timer);
  timer = undefined;
  if (base) { const b = base; base = null; useDoc.getState().endPreview(b); }
}
/** Mudança que já é um passo próprio (substituir tudo, mover páginas…). */
export function commitText(fn: (t: TextDoc) => TextDoc) {
  flushText();
  const { doc } = useDoc.getState();
  if (!doc.text) return;
  const next = fn(doc.text);
  if (next === doc.text) return;
  base = doc;
  useDoc.setState({ doc: { ...doc, text: next } });
  flushText();
}

/** Documento de texto novo a partir de um modelo (vira um caderno novo na Home). */
export async function newTextDocument(tpl?: TextTemplate, name?: string) {
  const doc = createDoc();
  const text = makeTextDoc(tpl, name);
  const title = name ?? (text.title || "Documento");
  const d: HirakuDoc = { ...doc, meta: { ...(doc.meta ?? {}), kind: "text", title }, text };
  useTextView.getState().set({ open: true, sub: "" });
  await createNotebookFromDoc(d, title);
}

/** Transforma o caderno atual num documento com texto (o quadro continua lá). */
export function addTextToCurrent() {
  const { doc } = useDoc.getState();
  if (isTextDoc(doc)) { useTextView.getState().set({ open: true }); return; }
  flushText();
  base = doc;
  useDoc.setState({ doc: { ...doc, meta: { ...(doc.meta ?? {}), kind: "text" }, text: doc.text ?? makeTextDoc(undefined, doc.meta?.title ?? "") } });
  flushText();
  useTextView.getState().set({ open: true, sub: "" });
}

export function downloadText(name: string, text: string, type: string, ext: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = (name.replace(/[\\/:*?"<>|]+/g, "").trim() || "documento") + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function downloadBytes(name: string, data: Uint8Array, type: string, ext: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type }));
  a.download = (name.replace(/[\\/:*?"<>|]+/g, "").trim() || "documento") + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Imprime (ou "Salvar como PDF") o HTML num iframe escondido. */
export function printHtml(html: string) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  f.srcdoc = html;
  f.onload = () => {
    try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { /* sem impressão neste ambiente */ }
    setTimeout(() => f.remove(), 60_000);
  };
  document.body.append(f);
}
