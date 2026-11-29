// Barra de menus (Arquivo, Editar, Exibir, Inserir, Objeto, Organizar, Ferramentas, Janela, Ajuda). Cada item é um
// comando do registro: o nome, o atalho atual e o "marcado" vêm de lá, então menu, teclado e paleta nunca divergem.
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { allCommands, commandById, inScope, runCommand, shortcutOf } from "./commands";
import { useUI } from "../core/ui";
import { useWorkspace } from "../core/workspace";
import { useDoc, useSel } from "../core/store";
import { useGroupCtx } from "../core/groupActions";
import { APP_VERSION } from "../core/repo";
import { checkForUpdates, isTauri } from "../core/updater";

type Item = string | "-" | { label: string; items: Item[] } | { label: string; act: () => void; hint?: string };

const MENUS: { label: string; items: () => Item[] }[] = [
  { label: "Arquivo", items: () => ["file.new", "file.newText", "text.add", "file.home", "-", "file.open", "file.save", "file.attach", "-", "file.export", "file.exportNotebook", "file.importPdf", "file.backup", "-", "page.new", "page.duplicate", "page.prev", "page.next",
    "-", { label: `Verificar atualizações · v${APP_VERSION}`, act: () => void checkForUpdates(true) },
    ...(isTauri() ? [] : [{ label: "Baixar o app", act: () => { location.href = `${import.meta.env.BASE_URL}download.html`; } } as Item])] },
  { label: "Editar", items: () => ["edit.undo", "edit.redo", "-", "edit.cut", "edit.copy", "edit.paste", "edit.duplicate", "edit.delete", "-",
    "edit.selectAll", "edit.selectAllPage", "edit.selectSame", "edit.escape", "-", "edit.text", "edit.eyedropper", "-", "edit.settings", "help.shortcuts"] },
  { label: "Exibir", items: () => ["view.zoomIn", "view.zoomOut", "view.zoom100", "view.fitAll", "view.fitSel", "-", "view.snapGrid", "text.toggle", "view.smartGuides", "ruler.snap", "ruler.clear", "-",
    "view.rotLeft", "view.rotRight", "view.rotReset", "view.flip", "-", "view.pages", "view.menubar", "view.optionsbar", "view.statusbar", "view.pills", "-", "view.focus"] },
  { label: "Inserir", items: () => ["insert.library", "insert.templates", "insert.mapTemplates", "-", "insert.sticky", "insert.todo", "insert.table", "insert.card", "insert.pageBlock", "-", "file.attach", "tool.text", "tool.mindmap", "tool.frame"] },
  { label: "Objeto", items: () => ["obj.group", "obj.ungroup", "obj.release", "-", "obj.enter", "obj.exit", "-", "obj.lock", "obj.unlockAll", "obj.hide", "obj.showAll", "-", "obj.warp", "obj.warpMesh", "-", "obj.frame", "obj.edit", "obj.connect"] },
  { label: "Camada", items: () => ["layer.new", "layer.duplicate", "layer.viaCopy", "layer.viaCut", "-", "layer.clip", "layer.mask", "layer.alphaLock", "layer.reference", "layer.folder", "layer.solo", "-",
    "layer.mergeDown", "layer.mergeVisible", "layer.flatten", "-", "layer.blendNext", "layer.blendPrev", "layer.above", "layer.below", "-", "panel.layers"] },
  { label: "Organizar", items: () => [
    "arr.front", "arr.forward", "arr.backward", "arr.back", "-",
    { label: "Alinhar", items: ["align.left", "align.hcenter", "align.right", "-", "align.top", "align.vcenter", "align.bottom"] },
    { label: "Distribuir", items: ["dist.h", "dist.v", "-", "dist.hc", "dist.vc"] },
    { label: "Igualar", items: ["eq.w", "eq.h", "eq.both"] },
    "arr.grid", "arr.center", "-", "arr.flipH", "arr.flipV", "arr.rotCW", "arr.rotCCW"] },
  { label: "Ferramentas", items: () => [
    ...allCommands().filter((c) => c.cat === "Ferramentas" && c.id.startsWith("tool.") && !["tool.sizeUp", "tool.sizeDown", "tool.eraserMode", "tool.recognize", "tool.fingerDraws"].includes(c.id)).map((c) => c.id),
    "-", { label: "Pincéis", items: allCommands().filter((c) => c.cat === "Pincéis").map((c) => c.id) },
    "tool.sizeUp", "tool.sizeDown", "tool.eraserMode", "tool.recognize", "tool.fingerDraws"] },
  { label: "Janela", items: () => [
    ...allCommands().filter((c) => c.id.startsWith("panel.")).map((c) => c.id), "-",
    { label: "Áreas de trabalho", items: [...useWorkspace.getState().list.map((w): Item => ({ label: (useWorkspace.getState().activeId === w.id ? "✓ " : "") + w.name, act: () => useWorkspace.getState().switchTo(w.id) })), "-", "ws.manage"] },
    "ws.restore", "ws.lock", "ws.hidePanels"] },
  { label: "Ajuda", items: () => ["help.palette", "help.shortcuts", "-", { label: "Sobre o HM Ideas", act: () => useUI.getState().setSettingsTab("sobre") }] },
];

function MenuList({ items, onDone, at, below }: { items: Item[]; onDone: () => void; at?: { x: number; y: number }; below?: { x: number; y: number } }) {
  const [openSub, setOpenSub] = useState<{ i: number; x: number; y: number } | null>(null);
  // submenus ficam em posição fixa (o menu de cima rola e cortaria um filho absoluto)
  // 0.30: o menu de cima também (a fileira de menus rola na tela estreita e cortaria o menu aberto)
  const style = at ? { position: "fixed" as const, left: Math.min(at.x, window.innerWidth - 270), top: Math.max(4, Math.min(at.y, window.innerHeight - 40 - Math.min(items.length * 30, window.innerHeight - 60))) }
    : below ? { position: "fixed" as const, left: Math.max(4, Math.min(below.x, window.innerWidth - 270)), top: below.y } : undefined;
  const subAt = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.right + 2, y: r.top - 6 }; };
  return (
    <div className={at ? "mb-menu sub" : "mb-menu"} role="menu" style={style}>
      {items.map((it, i) => {
        if (it === "-") return <div key={i} className="mb-sep" role="separator" />;
        if (typeof it === "string") {
          const c = commandById(it);
          if (!c) return null;
          const enabled = inScope(c.scope) && (!c.when || c.when());
          const checked = c.checked?.();
          return (
            <button key={it} role={checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={checked} className="mb-item" disabled={!enabled}
              onMouseEnter={() => setOpenSub(null)} onClick={() => { onDone(); requestAnimationFrame(() => runCommand(it)); }} title={c.hint}>
              <span className="mb-check">{checked ? "✓" : ""}</span>
              <span className="mb-label">{c.label}</span>
              <kbd>{shortcutOf(it)}</kbd>
            </button>
          );
        }
        if ("items" in it) {
          return (
            <div key={i} className="mb-subwrap" onMouseEnter={(e) => setOpenSub({ i, ...subAt(e.currentTarget) })}>
              <button role="menuitem" aria-haspopup="menu" aria-expanded={openSub?.i === i} className="mb-item" onClick={(e) => setOpenSub(openSub?.i === i ? null : { i, ...subAt(e.currentTarget) })}>
                <span className="mb-check" /><span className="mb-label">{it.label}</span><span className="mb-arrow">›</span>
              </button>
              {openSub?.i === i && <MenuList items={it.items} onDone={onDone} at={openSub} />}
            </div>
          );
        }
        return (
          <button key={i} role="menuitem" className="mb-item" onMouseEnter={() => setOpenSub(null)} onClick={() => { onDone(); it.act(); }} title={it.hint}>
            <span className="mb-check" /><span className="mb-label">{it.label}</span><kbd />
          </button>
        );
      })}
    </div>
  );
}

/** Ícone de cada área pronta (as do usuário usam o da área de origem ou o genérico). */
const WS_ICON: Record<string, JSX.Element> = {
  geral: <><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M3.5 9h17M9 9v11" /></>,
  desenho: <><path d="M14.5 4.5l5 5L10 19l-5.5.5.5-5.5z" /><path d="M12.5 6.5l5 5" /></>,
  mapas: <><circle cx="12" cy="12" r="2.5" /><circle cx="5" cy="6" r="2" /><circle cx="19" cy="6" r="2" /><circle cx="19" cy="18" r="2" /><path d="M10 10.5L6.6 7.3M14 10.5l3.4-3.2M14 13.5l3.4 3.2" /></>,
  escrita: <><path d="M5 6h14M5 10h14M5 14h9M5 18h6" /></>,
  estudos: <><path d="M3 9l9-4 9 4-9 4z" /><path d="M7 11v5c3 2 7 2 10 0v-5" /></>,
  organizacao: <><path d="M12 4l8 4-8 4-8-4z" /><path d="M4 12l8 4 8-4M4 16l8 4 8-4" /></>,
  minimalista: <rect x="4.5" y="4.5" width="15" height="15" rx="2" />,
  clipstudio: <><path d="M12 4a8 8 0 100 16c1.2 0 1.6-1 1.1-1.9-.6-1 .1-2.1 1.2-2.1H17a3 3 0 003-3c0-4.4-3.6-9-8-9z" /><circle cx="8" cy="11" r="1" /><circle cx="11" cy="7.5" r="1" /><circle cx="15.5" cy="8.5" r="1" /></>,
  goodnotes: <><path d="M6 4h11a2 2 0 012 2v13a1 1 0 01-1 1H7a2 2 0 01-2-2V5a1 1 0 011-1z" /><path d="M9 4v16" /></>,
  custom: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
};
const wsIcon = (preset?: string) => WS_ICON[preset ?? "custom"] ?? WS_ICON.custom;

/** Seletor de área de trabalho: ícone + nome; a lista mostra o ícone de cada área e leva à edição. */
function WorkspaceSwitcher({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const ws = useWorkspace();
  const cur = ws.list.find((w) => w.id === ws.activeId);
  return (
    <div className="mb-top">
      <button className={open ? "mb-btn ws on" : "mb-btn ws"} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} title="Área de trabalho">
        <Icon size={16}>{wsIcon(cur?.preset)}</Icon><span>{cur?.name ?? "Área"}</span>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="mb-menu ws-menu" role="menu" aria-label="Áreas de trabalho">
          {ws.list.map((w) => (
            <button key={w.id} role="menuitemradio" aria-checked={w.id === ws.activeId} className={w.id === ws.activeId ? "mb-item wsm-item on" : "mb-item wsm-item"}
              onClick={() => { setOpen(false); ws.switchTo(w.id); }}>
              <span className="wsm-ico"><Icon size={16}>{wsIcon(w.preset)}</Icon></span><span className="mb-label">{w.name}</span><span className="mb-check">{w.id === ws.activeId ? "✓" : ""}</span>
            </button>
          ))}
          <div className="mb-sep" />
          <button role="menuitem" className="mb-item wsm-item" onClick={() => { setOpen(false); useUI.getState().setSettingsTab("areas"); }}>
            <span className="wsm-ico" /><span className="mb-label">Editar áreas de trabalho…</span><kbd />
          </button>
        </div>
      )}
    </div>
  );
}

export function MenuBar() {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const belowOf = (el: HTMLElement | null | undefined) => { if (!el) return undefined; const r = el.getBoundingClientRect(); return { x: r.left, y: r.bottom + 4 }; };
  const notebook = useUI((s) => s.notebookName);
  // re-renderiza itens habilitados/marcados conforme seleção, histórico e contexto mudam
  useSel((s) => s.ids.length);
  useDoc((s) => s.past.length + s.future.length);
  useGroupCtx((s) => s.ctx);

  useEffect(() => {
    if (open === null) return;
    const off = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(null); } };
    document.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", off, true); window.removeEventListener("keydown", esc, true); };
  }, [open]);

  return (
    <div className="menubar" ref={ref} role="menubar" aria-label="Menu principal">
      <img className="mb-logo" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={20} height={20} />
      <div className="mb-menus">
        {MENUS.map((m, i) => (
          <div key={m.label} className="mb-top">
            <button ref={(el) => { btns.current[i] = el; }} role="menuitem" aria-haspopup="menu" aria-expanded={open === i} className={open === i ? "mb-btn on" : "mb-btn"}
              onClick={() => setOpen(open === i ? null : i)} onMouseEnter={() => { if (open !== null) setOpen(i); }}>
              {m.label}
            </button>
            {open === i && <MenuList items={m.items()} onDone={() => setOpen(null)} below={belowOf(btns.current[i])} />}
          </div>
        ))}
      </div>
      <span className="mb-fill" />
      <button className="mb-btn nb" onClick={() => useUI.getState().setNotebooksOpen(true)} title="Cadernos: trocar, criar e organizar">
        <Icon size={16}><path d="M6 4h11a2 2 0 012 2v13a1 1 0 01-1 1H7a2 2 0 01-2-2V5a1 1 0 011-1z" /><path d="M9 4v16" /></Icon>
        <span>{notebook || "Cadernos"}</span>
      </button>
      <WorkspaceSwitcher open={open === -1} setOpen={(v) => setOpen(v ? -1 : null)} />
      <button className="mb-btn icon" onClick={() => runCommand("help.palette")} aria-label="Procurar comando" title={`Procurar comando (${shortcutOf("help.palette")})`}>
        <Icon size={17}><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></Icon>
      </button>
      <button className="mb-btn icon" onClick={() => useUI.getState().setSettingsOpen(true)} aria-label="Configurações" title="Configurações">
        <Icon size={17}><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></Icon>
      </button>
    </div>
  );
}
