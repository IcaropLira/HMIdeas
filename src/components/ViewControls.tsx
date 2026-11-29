// Girar/espelhar a vista (0.21, como no Clip Studio): só a tela gira, o desenho não muda.
import { useView } from "../core/store";
import { Icon } from "./Icon";

export function ViewControls() {
  const rot = useView((s) => s.rot);
  const flip = useView((s) => s.flip);
  const setView = useView((s) => s.setView);
  return (
    <div className="viewctl" role="group" aria-label="Girar e espelhar a tela" data-nodrag>
      <button className="btn" title="Girar a tela para a esquerda (15°)" aria-label="Girar à esquerda" onClick={() => setView({ rot: rot - 15 })}>
        <Icon><path d="M4 12a8 8 0 1 0 3-6.2" /><path d="M4 4v5h5" /></Icon>
      </button>
      <button className={rot ? "btn on" : "btn"} title="Tela reta (zera o giro)" aria-label="Tela reta" onClick={() => setView({ rot: 0 })}>
        <span className="viewctl-deg">{Math.round(rot)}°</span>
      </button>
      <button className="btn" title="Girar a tela para a direita (15°)" aria-label="Girar à direita" onClick={() => setView({ rot: rot + 15 })}>
        <Icon><path d="M20 12a8 8 0 1 1-3-6.2" /><path d="M20 4v5h-5" /></Icon>
      </button>
      <button className={flip ? "btn on" : "btn"} aria-pressed={flip} title="Espelhar a tela (horizontal)" aria-label="Espelhar a tela" onClick={() => setView({ flip: !flip })}>
        <Icon><path d="M12 3v18" strokeDasharray="2 2" /><path d="M9 7L4 12l5 5z" /><path d="M15 7l5 5-5 5z" /></Icon>
      </button>
    </div>
  );
}
