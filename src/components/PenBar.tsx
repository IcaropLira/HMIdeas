// Faixa de canetas no estilo GoodNotes (0.21): tipos de caneta, 3 espessuras e cores favoritas num toque.
// Tocar de novo na espessura/cor ativa abre o ajuste dela (como no GoodNotes); "+" guarda a cor atual.
import { useState } from "react";
import { applyColor } from "../core/actions";
import { useTool } from "../core/store";
import { Icon } from "./Icon";

const PENS: { id: string; label: string; icon: JSX.Element }[] = [
  { id: "ink", label: "Caneta-tinteiro", icon: <><path d="M12 3l5 7-5 11-5-11z" /><path d="M12 10v5" /><circle cx="12" cy="10" r="1" /></> },
  { id: "ballpoint", label: "Esferográfica", icon: <><path d="M16 3l5 5L9 20l-6 1 1-6z" /><path d="M14 5l5 5" /></> },
  { id: "brushpen", label: "Caneta-pincel", icon: <><path d="M20 4l-8.5 8.5" /><path d="M11.5 12.5c-2.5-.5-4.5 1-4.5 3.5 0 1.5-1 2.5-3 3 2.5 2 7.5 1 8-1.5.4-2-.2-3.8-.5-5z" /></> },
  { id: "highlighter", label: "Marca-texto", icon: <><path d="M8 14l7-9 4 3-7 9z" /><path d="M5 20h14" strokeWidth="4" opacity=".45" /></> },
];

export function PenBar({ onMoreColors }: { onMoreColors: () => void }) {
  const t = useTool();
  const [edit, setEdit] = useState<null | { kind: "w"; i: number }>(null);
  const pen = t.tool === "pen";
  const pick = (id: string) => { t.setTool("pen"); t.setBrush(id); };
  const setWidth = (i: number) => {
    if (pen && Math.abs(t.width - t.penWidths[i]) < 0.01) { setEdit(edit ? null : { kind: "w", i }); return; }
    setEdit(null);
    if (!pen) t.setTool("pen");
    t.set({ width: t.penWidths[i] });
  };
  const addColor = () => {
    const c = t.color.toUpperCase();
    if (!t.penColors.some((x) => x.toUpperCase() === c)) t.set({ penColors: [...t.penColors, c].slice(-8) });
    else onMoreColors();
  };
  return (
    <div className="penbar" role="toolbar" aria-label="Canetas" data-nodrag>
      <div className="pb-group" role="radiogroup" aria-label="Tipo de caneta">
        {PENS.map((p) => (
          <button key={p.id} role="radio" aria-checked={pen && t.brush === p.id} className={pen && t.brush === p.id ? "pb-btn on" : "pb-btn"} title={p.label} aria-label={p.label} onClick={() => pick(p.id)}>
            <Icon>{p.icon}</Icon>
          </button>
        ))}
        <button className={t.recognize ? "pb-btn on" : "pb-btn"} aria-pressed={t.recognize} title="Formas: o traço vira forma reconhecida" aria-label="Reconhecer formas" onClick={() => t.set({ recognize: !t.recognize })}>
          <Icon><circle cx="9" cy="9" r="5" /><path d="M13 13l7 7-7 1z" /></Icon>
        </button>
      </div>
      <i className="pb-sep" />
      <div className="pb-group" role="radiogroup" aria-label="Espessura">
        {t.penWidths.map((w, i) => (
          <button key={i} role="radio" aria-checked={pen && Math.abs(t.width - w) < 0.01} className={pen && Math.abs(t.width - w) < 0.01 ? "pb-btn on" : "pb-btn"}
            title={`Espessura ${w} (toque de novo para ajustar)`} aria-label={`Espessura ${w}`} onClick={() => setWidth(i)}>
            <span className="pb-w" style={{ height: Math.max(1.5, Math.min(9, 1 + i * 2.6)) }} />
          </button>
        ))}
      </div>
      <i className="pb-sep" />
      <div className="pb-group" role="radiogroup" aria-label="Cores">
        {t.penColors.map((c, i) => {
          const on = t.color.toUpperCase() === c.toUpperCase();
          return (
            <button key={`${c}-${i}`} role="radio" aria-checked={on} className={on ? "pb-color on" : "pb-color"} style={{ background: c }} title={on ? "Toque de novo para mais cores" : c} aria-label={`Cor ${c}`}
              onClick={() => { if (on) onMoreColors(); else { applyColor(c, { remember: false }); if (!pen && t.tool !== "text") t.setTool("pen"); } }}
              onContextMenu={(e) => { e.preventDefault(); t.set({ penColors: t.penColors.filter((_, j) => j !== i) }); }} />
          );
        })}
        <button className="pb-add" onClick={addColor} title="Guardar a cor atual (botão direito numa cor remove)" aria-label="Adicionar cor">
          <Icon><path d="M12 7v10M7 12h10" /><circle cx="12" cy="12" r="9" strokeDasharray="3 2.5" /></Icon>
        </button>
      </div>
      {edit && (
        <div className="pb-pop" role="dialog" aria-label="Ajustar espessura">
          <input type="range" min={0.5} max={20} step={0.5} value={t.penWidths[edit.i]} aria-label="Espessura"
            onChange={(e) => {
              const v = +e.target.value;
              const ws = [...t.penWidths] as [number, number, number];
              ws[edit.i] = v;
              t.set({ penWidths: ws, width: v });
            }} />
          <output>{t.penWidths[edit.i]}</output>
        </div>
      )}
    </div>
  );
}
