// Barra do modo Deformar (0.25): tipo (ícones), grade da malha, recomeçar, aplicar e cancelar. Enter aplica, Esc cancela.
import { useEffect, type ReactNode } from "react";
import { Icon } from "./Icon";
import { applyWarp, cancelWarp, resetWarp, setWarpKind, useWarp, type WarpKind } from "./warpActions";

const KINDS: [WarpKind, string, ReactNode][] = [
  ["perspective", "Perspectiva: linhas retas continuam retas", <path key="p" d="M7 5h10l4 14H3z" />],
  ["distort", "Distorcer: cada canto livre (pode curvar)", <path key="d" d="M5 6l13-2 2 15-15-2z" />],
  ["mesh", "Malha: grade de pontos para dobrar", <><path key="m1" d="M4 5c5 2 11-2 16 0v14c-5-2-11 2-16 0z" /><path key="m2" d="M9.3 5.5v14M14.6 5v14M4 12c5 2 11-2 16 0" /></>],
];

export function WarpBar() {
  const { active, kind, cols } = useWarp();
  useEffect(() => {
    if (!active) return;
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.isContentEditable)) return;
      if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); applyWarp(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelWarp(); }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [active]);
  if (!active) return null;
  return (
    <div className="warpbar" role="toolbar" aria-label="Deformar">
      {KINDS.map(([id, label, ic]) => (
        <button key={id} className={"td-btn" + (kind === id ? " on" : "")} aria-pressed={kind === id} aria-label={label} title={label} onClick={() => setWarpKind(id)}>
          <Icon size={20}>{ic}</Icon>
        </button>
      ))}
      {kind === "mesh" && (
        <span className="seg">
          {[2, 3, 4, 6].map((n) => (
            <button key={n} className={cols === n ? "seg-btn on" : "seg-btn"} title={`Grade ${n}×${n}`} onClick={() => setWarpKind("mesh", n, n)}>{n}×{n}</button>
          ))}
        </span>
      )}
      <span className="td-sep" />
      <button className="td-btn" aria-label="Recomeçar" title="Recomeçar (volta as alças)" onClick={resetWarp}><Icon size={18}><path d="M4 12a8 8 0 108-8H7M7 1v6h6" /></Icon></button>
      <button className="td-btn" aria-label="Cancelar (Esc)" title="Cancelar (Esc)" onClick={cancelWarp}><Icon size={18}><path d="M6 6l12 12M18 6L6 18" /></Icon></button>
      <button className="btn primary sm" onClick={applyWarp} title="Aplicar (Enter)">Aplicar</button>
    </div>
  );
}
