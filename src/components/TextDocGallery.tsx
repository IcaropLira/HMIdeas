// Galeria "Novo documento de texto" (0.23): modelos com miniatura da página em vez de descrição.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { parsePage, plainText } from "../core/pageMd";
import { TEXT_TEMPLATES, lookOf, makeTextDoc, type TextDoc, type TextTemplate } from "../core/textDoc";
import { newTextDocument } from "./textDocActions";

export const useTextDocGallery = create<{ open: boolean; set: (open: boolean) => void }>((set) => ({ open: false, set: (open) => set({ open }) }));

/** Miniatura da primeira página do modelo: títulos, linhas, listas, tabela. */
export function TextThumb({ tpl }: { tpl: TextTemplate }) {
  return <TextPageThumb text={makeTextDoc(tpl)} />;
}

/** Miniatura de um documento de texto (capa na Home e modelos). */
export function TextPageThumb({ text: t }: { text: TextDoc }) {
  const look = lookOf(t);
  const B = parsePage(t.md).slice(0, 9);
  return (
    <div className={"tdt" + (look.width === "narrow" ? " narrow" : look.width === "wide" ? " wide" : "")} data-font={look.font}>
      <div className="tdt-cover" style={{ background: t.color }} />
      {t.icon && <span className="tdt-ic">{t.icon}</span>}
      <div className="tdt-title">{t.title || " "}</div>
      {B.map((b, i) => {
        const w = 40 + ((plainText(b.txt).length * 7 + i * 13) % 50);
        if (/^h\d$/.test(b.t)) return <div key={i} className={"tdt-h " + b.t}>{plainText(b.txt)}</div>;
        if (b.t === "tbl") return <div key={i} className="tdt-tbl">{Array.from({ length: 6 }, (_, k) => <i key={k} />)}</div>;
        if (b.t === "toc") return <div key={i} className="tdt-toc"><i /><i /><i /></div>;
        if (b.t === "div") return <hr key={i} />;
        const pre = b.t === "bul" ? "•" : b.t === "num" ? "1." : b.t === "todo" ? "☐" : "";
        return <div key={i} className={"tdt-line t-" + b.t}>{pre && <span>{pre}</span>}<i style={{ width: w + "%" }} /></div>;
      })}
      {!B.length && <><div className="tdt-line"><i style={{ width: "80%" }} /></div><div className="tdt-line"><i style={{ width: "62%" }} /></div></>}
    </div>
  );
}

export function TextDocGallery() {
  const open = useTextDocGallery((s) => s.open);
  const [name, setName] = useState("");
  useEffect(() => {
    if (!open) return;
    setName("");
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); useTextDocGallery.getState().set(false); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [open]);
  if (!open) return null;
  const pick = (tpl: TextTemplate) => {
    useTextDocGallery.getState().set(false);
    void newTextDocument(tpl, name.trim() || undefined);
  };
  return (
    <div className="pe-backdrop tdg-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) useTextDocGallery.getState().set(false); }}>
      <div className="tdg" role="dialog" aria-modal="true" aria-label="Novo documento de texto">
        <header>
          <strong>Novo documento de texto</strong>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (opcional)" aria-label="Nome do documento" autoFocus
            onKeyDown={(e) => { if (e.key === "Enter") pick(TEXT_TEMPLATES[0]); }} />
          <button className="btn" onClick={() => useTextDocGallery.getState().set(false)} aria-label="Fechar">✕</button>
        </header>
        <div className="tdg-grid">
          {TEXT_TEMPLATES.map((t) => (
            <button key={t.id} className="tdg-card" onClick={() => pick(t)} title={t.label}>
              <TextThumb tpl={t} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
