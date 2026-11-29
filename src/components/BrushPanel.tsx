import { useRef, useState } from "react";
import { Brush, getBrush, isNativeBrush, listBrushes } from "../core/brushes";
import {
  customBrushes, deleteCustomBrush, duplicateBrush, importBrushes, parseBrushPack, saveCustomBrushes,
  serializeBrushPack, serializeBrushPreset,
} from "../core/brushPresets";
import { activeBrushId, activeEngineCfg, pickBrush, useTool } from "../core/store";
import { useUI } from "../core/ui";
import { BrushPreview } from "./BrushPreview";
import { EnginePicker } from "./EnginePicker";
import { importSutFiles } from "./cspBrushes";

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
  const brushes = listBrushes().filter((b) => !q.trim() || norm(`${b.label} ${b.group ?? ""} ${b.hint}`).includes(norm(q.trim())));
  const current = getBrush(activeBrushId(t)); // a borracha usa a mesma biblioteca (ver `pickBrush`)
  const custom = customBrushes();
  const editable = !isNativeBrush(current.id);

  const fork = () => {
    const copy = duplicateBrush(current);
    saveCustomBrushes();
    pickBrush(copy.id);
    bump();
    useUI.getState().showToast(`Criado “${copy.label}”. Ajuste os controles abaixo.`);
  };

  const remove = () => {
    if (!editable) return;
    deleteCustomBrush(current.id);
    saveCustomBrushes();
    if (t.tool === "eraser") t.set({ eraserBrush: "paint" });
    else t.setBrush("pen");
    bump();
  };

  const importFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const suts = files.filter((f) => /\.sut$/i.test(f.name));
    if (suts.length) {
      const r = await importSutFiles(suts);
      bump();
      if (r.brushes[0]) { t.setBrush(r.brushes[0].id); t.setTool("pen"); }
      const msg = r.brushes.length ? `Importado${r.brushes.length === 1 ? "" : "s"} de .sut: ${r.brushes.map((b) => b.label).join(", ")}.` : "Nenhum pincel importado.";
      useUI.getState().showToast(r.notes.length ? `${msg} Avisos: ${r.notes.join("; ")}.` : msg);
      return;
    }
    try {
      const incoming = parseBrushPack(await file.text());
      const added = importBrushes(incoming, listBrushes());
      saveCustomBrushes();
      bump();
      useUI.getState().showToast(`Importado${added.length === 1 ? "" : "s"}: ${added.map((b) => b.label).join(", ")}.`);
    } catch (err) {
      useUI.getState().showToast(err instanceof Error ? err.message : "Não foi possível importar o preset.");
    }
  };

  const cfg = activeEngineCfg();

  return (
    <div className="panel brushpanel" role="dialog" aria-label="Pincéis">
      {listBrushes().length > 8 && (
        <input className="brush-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar pincel" aria-label="Procurar pincel" />
      )}
      {!brushes.length && <p className="hint">Nenhum pincel com “{q}”.</p>}
      {groupBrushes(brushes).map(([group, list]) => (
      <div key={group} className="brush-group">
      {group && <h4 className="brush-group-title">{group}</h4>}
      <div className="brushes" role="radiogroup" aria-label={group || "Pincel"}>
        {list.map((b) => (
          <button
            key={b.id}
            role="radio"
            aria-checked={current.id === b.id}
            className={current.id === b.id ? "brush on" : "brush"}
            title={b.hint}
            onClick={() => pickBrush(b.id)}
          >
            <BrushPreview brush={b} color={t.color} width={t.width} sens={t.pressureSens} taper={t.taper} opacity={t.opacity} cfg={cfg} />
            <span>{b.label}</span>
          </button>
        ))}
      </div>
      </div>
      ))}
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

/** Pincéis por grupo, na ordem em que aparecem (sem grupo = primeiro, sem título). */
function groupBrushes(list: Brush[]): [string, Brush[]][] {
  const out = new Map<string, Brush[]>();
  for (const b of list) {
    const g = b.group === "Clip Studio (importados)" ? "Importados (.sut)" : b.group ?? ""; // nome antigo (0.20)
    if (!out.has(g)) out.set(g, []);
    out.get(g)!.push(b);
  }
  return [...out.entries()];
}
