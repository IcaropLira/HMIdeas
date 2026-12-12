// Números e listas da Home (0.33), parte pura: fichas (flashcards) de um caderno, se ele é um board (quadro sem páginas
// fixas) e os anexos (imagens, PDFs, arquivos, vídeos e links) de todas as páginas.
import type { AttachmentElement, HirakuDoc, ID } from "./model";

/** Board = quadro infinito: não é documento de texto e nenhuma página tem tamanho fixo. */
export const isBoard = (doc: HirakuDoc) => doc.meta?.kind !== "text" && doc.pages.every((p) => !p.size);

export interface CardInfo { pageId: ID; id: ID; front: string; back: string; due: number | null }

/** Fichas do caderno na ordem das páginas. `due` = próxima revisão (null = nunca revisada). */
export function cardsOf(doc: HirakuDoc): CardInfo[] {
  const out: CardInfo[] = [];
  for (const p of doc.pages) for (const e of p.elements) {
    if (e.type !== "attachment" || e.block?.kind !== "flashcard") continue;
    const b = e.block;
    out.push({ pageId: p.id, id: e.id, front: b.front, back: b.back, due: b.srs ? b.srs.due : null });
  }
  return out;
}

/** Fichas para revisar agora (vencidas + nunca vistas). */
export const dueOf = (cards: CardInfo[], now: number) => cards.filter((c) => c.due === null || c.due <= now).length;

export type AttachKind = "image" | "pdf" | "file" | "video" | "link";
export interface AttachInfo { pageId: ID; pageName: string; id: ID; kind: AttachKind; title: string; src?: string; url?: string }
const ATTACH: AttachKind[] = ["image", "pdf", "file", "video", "link"];

/** Anexos do caderno. Os preenchimentos do balde (imagens "Preenchimento") ficam de fora: não são arquivos do usuário. */
export function attachmentsOf(doc: HirakuDoc): AttachInfo[] {
  const out: AttachInfo[] = [];
  for (const p of doc.pages) for (const e of p.elements) {
    if (e.type !== "attachment") continue;
    const a = e as AttachmentElement;
    if (!ATTACH.includes(a.kind as AttachKind)) continue;
    if (a.kind === "image" && (a.title === "Preenchimento" || a.name === "Preenchimento")) continue;
    out.push({ pageId: p.id, pageName: p.name, id: a.id, kind: a.kind as AttachKind, title: a.title || a.name || nameFor(a.kind as AttachKind), src: a.kind === "image" ? a.data : undefined, url: a.url || undefined });
  }
  return out;
}

const nameFor = (k: AttachKind) => ({ image: "Imagem", pdf: "PDF", file: "Arquivo", video: "Vídeo", link: "Link" })[k];

/** Texto curto para uma linha ("3 fichas", "1 ficha"). */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
