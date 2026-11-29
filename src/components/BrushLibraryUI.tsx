// Biblioteca de pincéis com pastas (0.30): abas de pasta, lista de pincéis com prévia larga e menus de pasta/pincel.
// Usada pela Subferramenta (uma pasta por vez, como os grupos de subferramenta) e pelo painel Pincéis (pastas abertas).
import { ReactNode, useEffect, useRef, useState } from "react";
import { Brush, getBrush, isNativeBrush } from "../core/brushes";
import { BrushFolder, FOLDER_ICONS, FolderIcon, addFolder, folderOf, moveFolder, renameFolder, setActiveFolder, setFolderIcon, toggleFolder, useBrushLib } from "../core/brushLibrary";
import { serializeBrushPreset } from "../core/brushPresets";
import { activeBrushId, activeEngineCfg, pickBrush, useTool } from "../core/store";
import { luminance } from "../core/theme";
import { useUI } from "../core/ui";
import { BrushPreview } from "./BrushPreview";
import { Icon } from "./Icon";
import { deleteBrush, deleteFolder, duplicateIntoFolder, exportFolder, importJsonInto, moveBrushTo } from "./brushEdit";
import { importSutFiles } from "./cspBrushes";

export const FOLDER_ICON: Record<FolderIcon, ReactNode> = {
  folder: <path d="M3.5 7.5a2 2 0 012-2h4l2 2h7a2 2 0 012 2v8a2 2 0 01-2 2h-13a2 2 0 01-2-2z" />,
  pen: <><path d="M4 20l1.2-4.6L15.5 5.1a2 2 0 012.8 0l.6.6a2 2 0 010 2.8L8.6 18.8z" /><path d="M13.5 7l3.5 3.5" /></>,
  pencil: <><path d="M4 20l2-6L16 4l4 4L10 18z" /><path d="M6 14l4 4M14 6l4 4" /></>,
  brush: <><path d="M20 4l-8.5 8.5" /><path d="M11.5 12.5c-2.5-.5-4.5 1-4.5 3.5 0 1.5-1 2.5-3 3 2.5 2 7.5 1 8-1.5.4-2-.2-3.8-.5-5z" /></>,
  ink: <><path d="M12 3c3 4.5 6 7.6 6 11a6 6 0 01-12 0c0-3.4 3-6.5 6-11z" /></>,
  marker: <><path d="M7 21v-4l9-9 4 4-9 9z" /><path d="M14 6l4 4" /><path d="M3 21h4" /></>,
  air: <><path d="M5 19l5-5" /><path d="M9 11l4 4 4-9-9 4z" /><circle cx="18" cy="16" r=".6" /><circle cx="20" cy="12" r=".6" /><circle cx="16" cy="19.5" r=".6" /></>,
  texture: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 8h.01M12 8h.01M16 8h.01M10 12h.01M14 12h.01M8 16h.01M12 16h.01M16 16h.01" strokeWidth="2.4" /></>,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />,
  import: <><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" /><path d="M4 16v2.5A1.5 1.5 0 005.5 20h13a1.5 1.5 0 001.5-1.5V16" /></>,
  round: <><circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="3" fill="currentColor" /></>,
  palette: <><path d="M12 3.5a8.5 8.5 0 100 17c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7h2a4.5 4.5 0 004.5-4.5C21 6.8 17 3.5 12 3.5z" /><circle cx="7.5" cy="11.5" r=".9" /><circle cx="10" cy="7.5" r=".9" /><circle cx="14.5" cy="7.5" r=".9" /></>,
  blend: <><circle cx="9" cy="12" r="5.5" /><circle cx="15" cy="12" r="5.5" /></>,
  leaf: <><path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15" /><path d="M5 19l8-8" /></>,
  sparkle: <><path d="M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7z" /><path d="M18 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" /></>,
};

const FOLDER_ICON_LABEL: Record<FolderIcon, string> = {
  folder: "Pasta", pen: "Caneta", pencil: "Lápis", brush: "Pincel", ink: "Tinta", marker: "Marcador", air: "Aerógrafo", texture: "Textura", star: "Favoritos", import: "Importados", round: "Redondo", palette: "Paleta", blend: "Mistura", leaf: "Folha", sparkle: "Brilho",
};

/** Cor da prévia: tinta escura sobre o painel escuro some; nesse caso a prévia sai clara (como nos programas de pintura). */
export function previewInk(color: string): string {
  const dark = typeof document !== "undefined" && document.documentElement.style.colorScheme === "dark";
  return dark && /^#[0-9a-f]{6}$/i.test(color) && luminance(color) < 0.42 ? "#E6E6E6" : color;
}

// ---------------- menu flutuante simples ----------------

export interface MenuItem { label: string; run?: () => void; danger?: boolean; disabled?: boolean; sub?: MenuItem[]; icon?: ReactNode }

export function useMenu() {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const off = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    document.addEventListener("pointerdown", off, true);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esc); };
  }, [menu]);
  useEffect(() => { ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus(); }, [menu]);
  const open = (e: { clientX: number; clientY: number; preventDefault?: () => void }, items: MenuItem[]) => {
    e.preventDefault?.();
    setMenu({ x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 40 - items.length * 30), items });
  };
  const node = menu && (
    <div ref={ref} className="mb-menu lib-menu" role="menu" style={{ position: "fixed", left: menu.x, top: Math.max(8, menu.y) }}>
      {menu.items.map((it, i) => it.sub ? (
        <div key={i} className="lib-sub">
          <div className="lib-sub-title">{it.label}</div>
          {it.sub.map((s, j) => (
            <button key={j} role="menuitem" className="mb-item" disabled={s.disabled} onClick={() => { setMenu(null); s.run?.(); }}>
              <span>{s.icon}</span><span className="mb-label">{s.label}</span><kbd />
            </button>
          ))}
        </div>
      ) : (
        <button key={i} role="menuitem" className={it.danger ? "mb-item danger" : "mb-item"} disabled={it.disabled} onClick={() => { setMenu(null); it.run?.(); }}>
          <span>{it.icon}</span><span className="mb-label">{it.label}</span><kbd />
        </button>
      ))}
    </div>
  );
  return { open, node, close: () => setMenu(null) };
}

// ---------------- arrastar pincel / pasta (HTML5; no toque use o menu "Mover para") ----------------

const DRAG_BRUSH = "application/x-hm-brush", DRAG_FOLDER = "application/x-hm-brush-folder";

const brushDragProps = (id: string) => ({
  draggable: true,
  onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(DRAG_BRUSH, id); e.dataTransfer.effectAllowed = "move"; },
});

// ---------------- abas de pasta ----------------

export function FolderTabs({ onPick }: { onPick?: (id: string) => void }) {
  const lib = useBrushLib((s) => s.lib);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const menu = useMenu();
  const fileRef = useRef<HTMLInputElement>(null);
  const importTo = useRef<string | null>(null);
  const update = useBrushLib.getState().update;

  const newFolder = () => {
    let id = "";
    update((l) => { const r = addFolder(l, "Nova pasta"); id = r.id; return setActiveFolder(r.lib, r.id); });
    setRenaming(id);
  };

  const folderMenu = (e: React.MouseEvent | React.PointerEvent, f: BrushFolder) => menu.open(e, [
    { label: "Renomear", run: () => setRenaming(f.id) },
    { label: "Importar pincéis para esta pasta…", run: () => { importTo.current = f.id; fileRef.current?.click(); } },
    { label: "Exportar pasta", run: () => exportFolder(f.id), disabled: !f.brushes.length },
    { label: "Ícone", sub: FOLDER_ICONS.map((ic) => ({ label: FOLDER_ICON_LABEL[ic], icon: <Icon size={15}>{FOLDER_ICON[ic]}</Icon>, run: () => update((l) => setFolderIcon(l, f.id, ic)) })) },
    { label: "Mover para a esquerda", run: () => update((l) => moveFolder(l, f.id, l.folders.findIndex((x) => x.id === f.id) - 1)), disabled: lib.folders[0]?.id === f.id },
    { label: "Mover para a direita", run: () => update((l) => moveFolder(l, f.id, l.folders.findIndex((x) => x.id === f.id) + 2)), disabled: lib.folders[lib.folders.length - 1]?.id === f.id },
    { label: "Nova pasta", run: newFolder },
    { label: "Excluir pasta (os pincéis vão para a vizinha)", danger: true, run: () => deleteFolder(f.id), disabled: lib.folders.length < 2 },
  ]);

  return (
    <div className="st-folders" role="tablist" aria-label="Pastas de pincéis">
      {lib.folders.map((f) => renaming === f.id ? (
        <input key={f.id} className="st-folder-name" autoFocus defaultValue={f.name} maxLength={32} aria-label="Nome da pasta"
          onBlur={(e) => { update((l) => renameFolder(l, f.id, e.target.value)); setRenaming(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRenaming(null); }} />
      ) : (
        <button key={f.id} role="tab" aria-selected={lib.active === f.id} className={(lib.active === f.id ? "st-folder on" : "st-folder") + (over === f.id ? " drop" : "")}
          title={`${f.name} (${f.brushes.length}) — duplo clique renomeia; botão direito abre o menu; arraste pincéis para cá`}
          onClick={() => { update((l) => setActiveFolder(l, f.id)); onPick?.(f.id); }}
          onDoubleClick={() => setRenaming(f.id)}
          onContextMenu={(e) => folderMenu(e, f)}
          draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_FOLDER, f.id); e.dataTransfer.effectAllowed = "move"; }}
          onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_BRUSH) || e.dataTransfer.types.includes(DRAG_FOLDER)) { e.preventDefault(); setOver(f.id); } }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            setOver(null);
            const b = e.dataTransfer.getData(DRAG_BRUSH), fd = e.dataTransfer.getData(DRAG_FOLDER);
            if (b) { moveBrushTo(b, f.id); useUI.getState().showToast(`“${getBrush(b).label}” foi para “${f.name}”.`); }
            else if (fd && fd !== f.id) update((l) => moveFolder(l, fd, l.folders.findIndex((x) => x.id === f.id)));
          }}>
          <Icon size={14}>{FOLDER_ICON[f.icon]}</Icon><span>{f.name}</span>
        </button>
      ))}
      <button className="st-folder add" onClick={newFolder} title="Nova pasta" aria-label="Nova pasta"><Icon size={14}><path d="M12 5v14M5 12h14" /></Icon></button>
      <input ref={fileRef} type="file" accept=".json,application/json,.sut" multiple hidden onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.currentTarget.value = "";
        void importFiles(files, importTo.current ?? undefined);
      }} />
      {menu.node}
    </div>
  );
}

/** Importa .sut e/ou .json; com `folderId`, tudo vai para essa pasta. */
export async function importFiles(files: File[], folderId?: string) {
  const ui = useUI.getState();
  const got: Brush[] = [];
  const notes: string[] = [];
  const suts = files.filter((f) => /\.sut$/i.test(f.name));
  if (suts.length) {
    const r = await importSutFiles(suts);
    got.push(...r.brushes);
    notes.push(...r.notes);
    if (folderId) for (const b of r.brushes) moveBrushTo(b.id, folderId);
  }
  for (const f of files.filter((x) => !/\.sut$/i.test(x.name))) {
    try { got.push(...(await importJsonInto(f, folderId))); } catch (err) { notes.push(`${f.name}: ${err instanceof Error ? err.message : "não foi possível ler"}`); }
  }
  if (got[0]) pickBrush(got[0].id);
  const msg = got.length ? `Importado${got.length === 1 ? "" : "s"}: ${got.map((b) => b.label).join(", ")}.` : "Nenhum pincel importado.";
  ui.showToast(notes.length ? `${msg} Avisos: ${notes.join("; ")}.` : msg);
}

// ---------------- lista de pincéis de uma pasta ----------------

function download(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BrushRows({ folder, wide = true }: { folder: BrushFolder; wide?: boolean }) {
  const t = useTool();
  useBrushLib((s) => s.rev);
  const lib = useBrushLib((s) => s.lib);
  const menu = useMenu();
  const [over, setOver] = useState<number | null>(null);
  const cfg = activeEngineCfg();
  const cur = t.tool !== "eraser" || t.eraserMode === "brush" ? activeBrushId(t) : null;
  const color = previewInk(t.tool === "pen" ? t.color : "#8A8F98");
  const listRef = useRef<HTMLDivElement>(null);
  // 0.32: o pincel ativo fica à vista na lista (pastas longas, pincel escolhido por atalho ou em outro painel)
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(".st-brush.on");
    let sc = el?.parentElement ?? null;
    while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
    if (!el || !sc) return;
    const a = el.getBoundingClientRect(), b = sc.getBoundingClientRect();
    const bottom = b.bottom - 30; // a barra de botões fica grudada embaixo da lista
    if (a.top < b.top) sc.scrollTop -= b.top - a.top + 4;
    else if (a.bottom > bottom) sc.scrollTop += a.bottom - bottom + 4;
  }, [cur, folder.id]);

  const brushMenu = (e: React.MouseEvent, b: Brush) => menu.open(e, [
    { label: "Duplicar", run: () => pickBrush(duplicateIntoFolder(b).id) },
    { label: "Editar no estúdio…", run: () => { pickBrush(b.id); useUI.getState().setBrushStudioOpen(true); } },
    { label: "Exportar pincel", run: () => download(`${b.id}.hbrush.json`, serializeBrushPreset(b)) },
    { label: "Mover para", sub: lib.folders.filter((f) => f.id !== folder.id).map((f) => ({ label: f.name, icon: <Icon size={15}>{FOLDER_ICON[f.icon]}</Icon>, run: () => moveBrushTo(b.id, f.id) })) },
    { label: isNativeBrush(b.id) ? "Pincel nativo (não pode ser excluído)" : "Excluir pincel", danger: true, disabled: isNativeBrush(b.id), run: () => { deleteBrush(b.id); } },
  ]);

  if (!folder.brushes.length) {
    return (
      <div className="st-empty" onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_BRUSH)) e.preventDefault(); }}
        onDrop={(e) => { const b = e.dataTransfer.getData(DRAG_BRUSH); if (b) moveBrushTo(b, folder.id); }}>
        Pasta vazia. Arraste pincéis para cá, importe ou duplique um pincel.
      </div>
    );
  }
  return (
    <div ref={listRef} className={wide ? "st-list" : "st-list grid"} role="radiogroup" aria-label={`Pincéis: ${folder.name}`}>
      {folder.brushes.map((id, i) => {
        const b = getBrush(id);
        if (b.id !== id) return null;
        const on = cur === id;
        return (
          <button key={id} role="radio" aria-checked={on} className={(on ? "st-brush on" : "st-brush") + (over === i ? " drop" : "")} title={b.hint || b.label}
            onClick={() => pickBrush(id)} onDoubleClick={() => { pickBrush(id); useUI.getState().setBrushStudioOpen(true); }}
            onContextMenu={(e) => brushMenu(e, b)}
            {...brushDragProps(id)}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_BRUSH)) { e.preventDefault(); setOver(i); } }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => { setOver(null); const m = e.dataTransfer.getData(DRAG_BRUSH); if (m && m !== id) moveBrushTo(m, folder.id, i); }}>
            <span className="st-bprev"><BrushPreview brush={b} color={color} width={Math.min(t.width, 6)} sens={t.pressureSens} taper={t.taper} opacity={t.opacity} cfg={cfg} w={wide ? 220 : 120} h={wide ? 30 : 34} /></span>
            <span className="st-bname">{b.label}</span>
          </button>
        );
      })}
      {menu.node}
    </div>
  );
}

/** Pasta onde está o pincel ativo (abre nela ao trocar de pincel por atalho ou pela barra). */
export function useFollowActiveFolder() {
  const t = useTool();
  const id = activeBrushId(t);
  useEffect(() => {
    const lib = useBrushLib.getState().lib;
    const f = folderOf(lib, id);
    if (f && f.id !== lib.active) useBrushLib.getState().update((l) => setActiveFolder(l, f.id));
  }, [id]);
}

/** Pastas abertas/fechadas, uma embaixo da outra (painel Pincéis). */
export function FolderSections({ filter }: { filter?: (b: Brush) => boolean }) {
  const lib = useBrushLib((s) => s.lib);
  const update = useBrushLib.getState().update;
  return (
    <div className="lib-sections">
      {lib.folders.map((f) => {
        const list = filter ? { ...f, brushes: f.brushes.filter((id) => filter(getBrush(id))) } : f;
        if (filter && !list.brushes.length) return null;
        const open = filter ? true : f.open;
        return (
          <section key={f.id} className="lib-sec">
            <button className="lib-sec-head" aria-expanded={open} onClick={() => update((l) => toggleFolder(l, f.id))}
              onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_BRUSH)) e.preventDefault(); }}
              onDrop={(e) => { const b = e.dataTransfer.getData(DRAG_BRUSH); if (b) moveBrushTo(b, f.id); }}>
              <Icon size={12}>{open ? <path d="M6 9l6 6 6-6" /> : <path d="M9 6l6 6-6 6" />}</Icon>
              <Icon size={15}>{FOLDER_ICON[f.icon]}</Icon><span>{f.name}</span><small>{f.brushes.length}</small>
            </button>
            {open && <BrushRows folder={list} wide={false} />}
          </section>
        );
      })}
    </div>
  );
}
