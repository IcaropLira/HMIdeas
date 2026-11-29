import { useRef, useState } from "react";
import { Brush, getBrush, isNativeBrush, listBrushes } from "../core/brushes";
import { customBrushes, serializeBrushPack, serializeBrushPreset } from "../core/brushPresets";
import { addFolder, useBrushLib } from "../core/brushLibrary";
import { activeBrushId, pickBrush, useTool } from "../core/store";
import { useUI } from "../core/ui";
import { FolderSections, importFiles } from "./BrushLibraryUI";
import { deleteBrush, duplicateIntoFolder } from "./brushEdit";
import { EnginePicker } from "./EnginePicker";

function downloadPreset(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Painel de pincéis: escolher, personalizar (cópia editável), importar e exportar. */
export function BrushPanel() {
  const t = useTool();
  const fileRef = useRef<HTMLInputElement>(null);
  const [, refresh] = useState(0);
  const bump = () => refresh((v) => v + 1);
  const [q, setQ] = useState("");
  const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const brushes = listBrushes().filter((b) => !q.trim() || norm(`${b.label} ${b.group ?? ""} ${b.tags ?? ""} ${b.hint}`).includes(norm(q.trim())));
  const current = getBrush(activeBrushId(t)); // a borracha usa a mesma biblioteca (ver `pickBrush`)
  const custom = customBrushes();
  const editable = !isNativeBrush(current.id);

  const fork = () => {
    const copy = duplicateIntoFolder(current);
    pickBrush(copy.id);
    bump();
    useUI.getState().showToast(`Criado “${copy.label}”. Ajuste os controles abaixo.`);
  };

  const remove = () => {
    if (!editable) return;
    deleteBrush(current.id);
    bump();
  };

  const importFile = async (files: File[]) => {
    if (!files.length) return;
    await importFiles(files);
    bump();
  };

  return (
    <div className="panel brushpanel" role="dialog" aria-label="Pincéis">
      {listBrushes().length > 8 && (
        <input className="brush-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar pincel" aria-label="Procurar pincel" />
      )}
      {!brushes.length && <p className="hint">Nenhum pincel com “{q}”.</p>}
      {/* 0.30: pastas da biblioteca (abrir/fechar, arrastar pincéis entre pastas, botão direito = menu) */}
      <FolderSections filter={q.trim() ? (b: Brush) => brushes.includes(b) : undefined} />
      <div className="row brush-folder-row">
        <button className="chip" type="button" onClick={() => { useBrushLib.getState().update((l) => addFolder(l, "Nova pasta").lib); bump(); }}>Nova pasta</button>
      </div>
      <label className="slider">
        <span>Opacidade</span>
        <input type="range" min={0.1} max={1} step={0.05} value={t.opacity} onChange={(e) => t.set({ opacity: +e.target.value })} />
        <output>{Math.round(t.opacity * 100)}%</output>
      </label>
      {current.hint && <p className="hint">{current.hint}</p>}

      {/* 0.30: a edição completa (ponta, sensores e curvas, textura, estabilização…) fica no estúdio do pincel */}
      <div className="row brush-edit-row">
        <button className="chip on" type="button" onClick={() => useUI.getState().setBrushStudioOpen(true)} title="Ponta, tamanho e pressão, espaçamento, opacidade e fluxo, rotação, spray, cor, textura e estabilização">Editar pincel…</button>
        <button className="chip" type="button" onClick={fork}>Duplicar</button>
        {editable && <button className="chip danger" type="button" onClick={remove}>Excluir</button>}
      </div>

      {/* 0.29: o motor do traço fica recolhido no fim; o foco do painel são os pincéis */}
      <details className="pp-adv">
        <summary>Motor do traço</summary>
        <EnginePicker />
      </details>

      <div className="brush-actions">
        <button className="chip" type="button" onClick={() => fileRef.current?.click()} title="Pincéis .sut (ponta de imagem, spray, giro, variação de cor e textura) ou presets do HM Ideas (.json). Aquarela, pincel duplo, .kpp e .abr ainda não.">Importar pincel…</button>
        <button className="chip" type="button" onClick={() => downloadPreset(`${current.id}.hbrush.json`, serializeBrushPreset(current))}>Exportar selecionado</button>
        {custom.length > 0 && <button className="chip" type="button" onClick={() => downloadPreset("hmideas-brushes.json", serializeBrushPack(custom))}>Exportar meus pincéis ({custom.length})</button>}
        <input ref={fileRef} type="file" accept=".json,application/json,.sut" multiple hidden onChange={(e) => { void importFile([...(e.target.files ?? [])]); e.currentTarget.value = ""; }} />
      </div>
    </div>
  );
}
