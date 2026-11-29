import { ReactNode, useRef, useState } from "react";
import { Brush, DEFAULT_MIN_SIZE, DEFAULT_PRESSURE_CURVE, DEFAULT_TAPER_START, getBrush, isNativeBrush, listBrushes, registerBrush } from "../core/brushes";
import {
  customBrushes, deleteCustomBrush, duplicateBrush, importBrushes, parseBrushPack, saveCustomBrushes,
  serializeBrushPack, serializeBrushPreset,
} from "../core/brushPresets";
import { activeBrushId, activeEngineCfg, pickBrush, useTool } from "../core/store";
import { useUI } from "../core/ui";
import { BrushPreview } from "./BrushPreview";
import { EnginePicker } from "./EnginePicker";
import { DEFAULT_TIP, DabTip } from "../core/engine";
import { importSutFiles } from "./cspBrushes";

function downloadPreset(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  /** Texto do valor (padrão: porcentagem). */
  fmt?: (v: number) => string;
  hint?: ReactNode;
}

function Slider({ label, value, min, max, step, onChange, fmt, hint }: SliderProps) {
  return (
    <label className="slider" title={typeof hint === "string" ? hint : undefined}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <output>{fmt ? fmt(value) : `${Math.round(value * 100)}%`}</output>
    </label>
  );
}

/** Painel de pincéis: escolher, personalizar (cópia editável), importar e exportar. */
export function BrushPanel() {
  const t = useTool();
  const fileRef = useRef<HTMLInputElement>(null);
  const [, refresh] = useState(0);
  const bump = () => refresh((v) => v + 1);
  const brushes = listBrushes();
  const current = getBrush(activeBrushId(t)); // a borracha usa a mesma biblioteca (ver `pickBrush`)
  const custom = customBrushes();
  const editable = !isNativeBrush(current.id);

  /** Altera o brush personalizado ativo. Traços já feitos não mudam: guardam uma cópia da dinâmica. */
  const patch = (p: Partial<Brush>) => {
    if (!editable) return;
    registerBrush({ ...current, ...p });
    saveCustomBrushes();
    bump();
  };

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
  const tip = { ...DEFAULT_TIP, ...current.tip };
  const patchTip = (p: Partial<DabTip>) => patch({ tip: { ...current.tip, ...p } });
  const minSize = current.minSize ?? DEFAULT_MIN_SIZE;
  const taperStart = current.taperStart ?? DEFAULT_TAPER_START;
  const curve = current.pressureCurve ?? DEFAULT_PRESSURE_CURVE;

  return (
    <div className="panel brushpanel" role="dialog" aria-label="Pincéis">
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

      <details className="editor" open={editable}>
        <summary>Personalizar este pincel</summary>
        {editable ? (
          <div className="editor-body">
            <label className="field">
              <span>Nome</span>
              <input
                type="text"
                maxLength={48}
                value={current.label}
                onChange={(e) => patch({ label: e.target.value.slice(0, 48) || "Pincel" })}
              />
            </label>
            <Slider label="Tamanho (× espessura)" value={current.size} min={0.2} max={8} step={0.1} fmt={(v) => `${v.toFixed(1)}×`} onChange={(v) => patch({ size: v })} />
            <Slider label="Pressão muda a espessura" value={current.thinning} min={0} max={1} step={0.05} onChange={(v) => patch({ thinning: v })} hint="Caneta de mesa: 0% = largura fixa" />
            <Slider label="Velocidade muda a espessura" value={current.simThinning} min={0} max={1} step={0.05} onChange={(v) => patch({ simThinning: v })} hint="Mouse e dedo: rápido = mais fino" />
            <Slider label="Espessura mínima" value={minSize} min={0} max={1} step={0.05} onChange={(v) => patch({ minSize: v })} />
            <Slider label="Curva da pressão" value={curve} min={0.4} max={2.5} step={0.1} fmt={(v) => (v < 0.95 ? "macia" : v > 1.05 ? "firme" : "linear")} onChange={(v) => patch({ pressureCurve: v })} hint="Macia: engrossa com pouca força. Firme: exige mais força." />
            <Slider label="Suavizar o caminho" value={current.smoothing} min={0} max={1} step={0.05} onChange={(v) => patch({ smoothing: v })} />
            <Slider label="Estabilizador" value={current.streamline} min={0} max={1} step={0.05} onChange={(v) => patch({ streamline: v })} hint="Segura o tremido sem atrasar a ponta em traços rápidos" />
            <div className="row" role="radiogroup" aria-label="Afilamento">
              <span className="rowlabel">Afilamento</span>
              <button role="radio" aria-checked={current.taper === null} className={current.taper === null ? "chip on" : "chip"} onClick={() => patch({ taper: null })}>Da barra</button>
              <button role="radio" aria-checked={current.taper !== null} className={current.taper !== null ? "chip on" : "chip"} onClick={() => patch({ taper: current.taper ?? 0.3 })}>Fixo</button>
            </div>
            {current.taper !== null && (
              <>
                <Slider label="Afilamento do fim" value={current.taper} min={0} max={1} step={0.05} onChange={(v) => patch({ taper: v })} />
                <Slider label="Afilamento do início" value={taperStart} min={0} max={1} step={0.05} onChange={(v) => patch({ taperStart: v })} />
              </>
            )}
            <div className="row" role="radiogroup" aria-label="Pontas">
              <span className="rowlabel">Pontas</span>
              <button role="radio" aria-checked={current.round} className={current.round ? "chip on" : "chip"} onClick={() => patch({ round: true })}>Redondas</button>
              <button role="radio" aria-checked={!current.round} className={!current.round ? "chip on" : "chip"} onClick={() => patch({ round: false })}>Retas</button>
            </div>
            <div className="row" role="radiogroup" aria-label="Ponta do pincel">
              <span className="rowlabel">Ponta</span>
              {([["auto", "Do motor"], ["ribbon", "Fita"], ["dab", "Carimbos"]] as const).map(([v, l]) => (
                <button key={v} role="radio" aria-checked={(current.render ?? "auto") === v} className={(current.render ?? "auto") === v ? "chip on" : "chip"} onClick={() => patch({ render: v })}>{l}</button>
              ))}
            </div>
            {(current.render === "dab" || ((current.render ?? "auto") === "auto" && cfg.render === "dab")) && (
              <>
                <Slider label="Espaçamento" value={tip.spacing} min={0.02} max={1} step={0.01} onChange={(v) => patchTip({ spacing: v })} hint="Distância entre carimbos (fração do diâmetro)" />
                <Slider label="Dureza da borda" value={tip.hardness} min={0} max={1} step={0.05} onChange={(v) => patchTip({ hardness: v })} />
                <Slider label="Fluxo" value={tip.flow} min={0.02} max={1} step={0.02} onChange={(v) => patchTip({ flow: v })} hint="Opacidade de cada carimbo: baixo acumula como aerógrafo" />
                <Slider label="Arredondamento" value={tip.roundness} min={0.1} max={1} step={0.05} onChange={(v) => patchTip({ roundness: v })} hint="Menor = ponta achatada (caligrafia)" />
                <Slider label="Ângulo da ponta" value={tip.angle} min={-90} max={90} step={5} fmt={(v) => `${v}°`} onChange={(v) => patchTip({ angle: v })} />
                <Slider label="Variação de tamanho" value={tip.jitter} min={0} max={1} step={0.05} onChange={(v) => patchTip({ jitter: v })} />
                <Slider label="Pressão → opacidade" value={current.pressureOpacity ?? 0} min={0} max={1} step={0.05} onChange={(v) => patch({ pressureOpacity: v })} />
                <div className="row"><button className={tip.follow ? "chip on" : "chip"} aria-pressed={tip.follow} onClick={() => patchTip({ follow: !tip.follow })}>Ponta gira com o traço</button></div>
                <Slider label="Giro aleatório" value={tip.rotRandom ?? 0} min={0} max={1} step={0.05} onChange={(v) => patchTip({ rotRandom: v })} />
                <Slider label="Spray (espalhar)" value={tip.scatter ?? 0} min={0} max={6} step={0.1} fmt={(v) => (v ? `${v.toFixed(1)}×` : "não")} onChange={(v) => patchTip({ scatter: v })} hint="Carimbos espalhados em volta do caminho" />
                {(tip.scatter ?? 0) > 0 && <Slider label="Carimbos por passo" value={tip.count ?? 1} min={1} max={12} step={1} fmt={(v) => `${v}`} onChange={(v) => patchTip({ count: v })} />}
                <Slider label="Variação de matiz" value={tip.hueJ ?? 0} min={0} max={1} step={0.02} onChange={(v) => patchTip({ hueJ: v })} />
                <Slider label="Variação de saturação" value={tip.satJ ?? 0} min={0} max={1} step={0.02} onChange={(v) => patchTip({ satJ: v })} />
                <Slider label="Variação de brilho" value={tip.valJ ?? 0} min={0} max={1} step={0.02} onChange={(v) => patchTip({ valJ: v })} />
                {current.texture && <Slider label="Escala da textura" value={current.texture.scale} min={0.2} max={6} step={0.1} fmt={(v) => `${v.toFixed(1)}×`} onChange={(v) => patch({ texture: { ...current.texture!, scale: v } })} />}
              </>
            )}
            <Slider label="Opacidade do pincel" value={current.opacity} min={0.05} max={1} step={0.05} onChange={(v) => patch({ opacity: v })} />
            <div className="row" role="radiogroup" aria-label="Mistura">
              <span className="rowlabel">Mistura</span>
              <button role="radio" aria-checked={current.blend === "normal"} className={current.blend === "normal" ? "chip on" : "chip"} onClick={() => patch({ blend: "normal" })}>Normal</button>
              <button role="radio" aria-checked={current.blend === "multiply"} className={current.blend === "multiply" ? "chip on" : "chip"} onClick={() => patch({ blend: "multiply" })}>Multiplicar</button>
            </div>
            <div className="row">
              <button className="chip" type="button" onClick={fork}>Duplicar</button>
              <button className="chip danger" type="button" onClick={remove}>Excluir pincel</button>
            </div>
          </div>
        ) : (
          <div className="editor-body">
            <p className="hint">Os pincéis nativos não mudam. Crie uma cópia para ajustar pressão, suavização, afilamento, pontas, opacidade e mistura.</p>
            <div className="row">
              <button className="chip" type="button" onClick={fork}>Duplicar para editar</button>
            </div>
          </div>
        )}
      </details>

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
