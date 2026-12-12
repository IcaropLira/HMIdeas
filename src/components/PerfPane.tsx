// Configurações → Desempenho (0.34) e o medidor de quadros por segundo.
import { ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { MODE_INFO, PerfMode, ResCap, bootAntialias, renderResolution, usePerf } from "../core/perf";
import { activeRenderer, RenderInfo } from "../render/sceneRegistry";
import { useDoc, selectActivePage } from "../core/store";

const MODE_ICON: Record<Exclude<PerfMode, "custom">, ReactNode> = {
  balanced: <><path d="M12 4v16M5 8h14" /><path d="M5 8l-3 6a3 3 0 006 0zM19 8l-3 6a3 3 0 006 0z" /></>,
  max: <path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z" />,
  quality: <><path d="M12 3l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" /></>,
  battery: <><rect x="3" y="7" width="16" height="10" rx="2" /><path d="M21 10.5v3M6.5 10v4M10 10v4" /></>,
};

function Switch({ on, onChange, label, hint, extra }: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string; extra?: ReactNode }) {
  return (
    <div className="perf-row">
      <button className="toggle" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
        <span className="toggle-text"><b>{label}</b><small>{hint}</small></span>
        <span className={on ? "switch on" : "switch"} aria-hidden="true"><i /></span>
      </button>
      {extra}
    </div>
  );
}

function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg perf-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => <button key={String(v)} role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

/** Quadros por segundo do navegador (o que o app consegue entregar), medido com requestAnimationFrame. */
function useFps(on: boolean): { fps: number; worst: number } {
  const [v, setV] = useState({ fps: 0, worst: 0 });
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now(), start = last, n = 0, worst = 0;
    const tick = (t: number) => {
      const dt = t - last; last = t; n++; if (dt > worst) worst = dt;
      if (t - start >= 1000) { setV({ fps: Math.round((n * 1000) / (t - start)), worst: Math.round(worst) }); start = t; n = 0; worst = 0; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  return v;
}

export function PerfPane() {
  const p = usePerf();
  const fps = useFps(true);
  const [info, setInfo] = useState<RenderInfo | null>(null);
  const count = useDoc((s) => selectActivePage(s).elements.length);
  useEffect(() => {
    const read = () => setInfo(activeRenderer()?.diagnostics?.() ?? null);
    read();
    const id = setInterval(read, 1500);
    return () => clearInterval(id);
  }, [p.resolution, p.gpuFreeze]);
  const dpr = window.devicePixelRatio || 1;
  const res = renderResolution(p.resolution, dpr);
  const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("pt-BR");
  return (
    <div className="set-cards">
      <section className="set-card">
        <header>
          <span className="set-ic"><Icon size={22}><path d="M4 18a8 8 0 1116 0" /><path d="M12 18l4-6" /></Icon></span>
          <div><h3>Modo de desempenho</h3><p>Escolha um ponto de partida; os ajustes abaixo afinam.</p></div>
          {p.mode === "custom" && <span className="perf-badge">Personalizado</span>}
        </header>
        <div className="perf-modes" role="radiogroup" aria-label="Modo de desempenho">
          {MODE_INFO.map((m) => (
            <button key={m.id} role="radio" aria-checked={p.mode === m.id} className={p.mode === m.id ? "perf-mode on" : "perf-mode"} onClick={() => p.setMode(m.id)}>
              <span className="perf-mode-ic"><Icon size={22}>{MODE_ICON[m.id]}</Icon></span>
              <b>{m.label}</b><small>{m.hint}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="set-card">
        <header>
          <span className="set-ic"><Icon size={22}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></Icon></span>
          <div><h3>Quadro de desenho</h3><p>Quanto trabalho a placa de vídeo faz a cada quadro.</p></div>
        </header>
        <div className="perf-grid">
          <div className="perf-field">
            <span className="perf-label">Resolução do quadro</span>
            <Seg<ResCap> label="Resolução" value={p.resolution} onChange={(v) => p.patch({ resolution: v })}
              options={[["native", "Total"], [2, "Até 2×"], [1.5, "Até 1,5×"], [1, "1×"]]} />
            <small>Sua tela: {fmt(dpr)}× · desenhando em {fmt(res)}×{res < dpr ? ` (${Math.round((1 - (res * res) / (dpr * dpr)) * 100)}% menos pixels)` : ""}</small>
          </div>
          <div className="perf-field">
            <span className="perf-label">Quadros por segundo</span>
            <Seg<0 | 60 | 30> label="Quadros por segundo" value={p.fpsCap} onChange={(v) => p.patch({ fpsCap: v })} options={[[0, "Sem limite"], [60, "60"], [30, "30"]]} />
            <small>30 economiza bateria; "sem limite" acompanha telas de 120 Hz.</small>
          </div>
          <Switch on={p.antialias} onChange={(v) => p.patch({ antialias: v })} label="Bordas suavizadas" hint="Contornos sem serrilhado (custa mais em telas grandes)."
            extra={p.antialias !== bootAntialias && <button className="chip perf-reload" onClick={() => location.reload()}>Vale ao reabrir · Reabrir agora</button>} />
          <Switch on={p.gpuFreeze} onChange={(v) => p.patch({ gpuFreeze: v })} label="Cópia rápida da página" hint="Ao encostar a caneta, a página é fotografada dentro da placa de vídeo." />
          <Switch on={p.prediction} onChange={(v) => p.patch({ prediction: v })} label="Previsão da caneta" hint="O traço acompanha a ponta mais de perto (só caneta)." />
        </div>
      </section>

      <section className="set-card">
        <header>
          <span className="set-ic"><Icon size={22}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /></Icon></span>
          <div><h3>Interface</h3><p>Efeitos que não mudam o desenho.</p></div>
        </header>
        <div className="perf-grid">
          <Switch on={p.effects} onChange={(v) => p.patch({ effects: v })} label="Sombras, desfoques e transições" hint="Desligado, painéis e menus ficam chapados e mais leves." />
          <Switch on={p.liveThumbs} onChange={(v) => p.patch({ liveThumbs: v })} label="Miniaturas ao vivo" hint="Desligado, as miniaturas das páginas e camadas esperam uma pausa." />
          <Switch on={p.showFps} onChange={(v) => p.patch({ showFps: v })} label="Medidor de quadros" hint="Mostra os quadros por segundo no canto da tela." />
        </div>
      </section>

      <section className="set-card">
        <header>
          <span className="set-ic"><Icon size={22}><path d="M3 12h4l3-8 4 16 3-8h4" /></Icon></span>
          <div><h3>Agora</h3><p>O que o app está usando neste aparelho.</p></div>
        </header>
        <dl className="perf-info">
          <div><dt>Quadros por segundo</dt><dd className={fps.fps && fps.fps < 45 ? "warn" : ""}>{fps.fps || "…"} <small>pior quadro {fps.worst} ms</small></dd></div>
          <div><dt>Placa de vídeo</dt><dd>{info?.gpu || "—"} <small>{info?.webgl}</small></dd></div>
          <div><dt>Quadro</dt><dd>{info ? `${info.width} × ${info.height} px` : "—"} <small>{info ? `${fmt(info.resolution)}× · ${info.antialias ? "suavizado" : "sem suavização"}` : ""}</small></dd></div>
          <div><dt>Cópia da página</dt><dd>{info?.freeze === "gpu" ? "Placa de vídeo" : info?.freeze === "cpu" ? "Memória (mais lenta)" : "Ainda não usada"}</dd></div>
          <div><dt>Objetos nesta página</dt><dd>{count.toLocaleString("pt-BR")}</dd></div>
        </dl>
      </section>
    </div>
  );
}

/** Medidor flutuante (Desempenho → Medidor de quadros). Escreve direto no DOM: não re-renderiza o React a cada segundo. */
export function FpsMeter() {
  const on = usePerf((s) => s.showFps);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now(), start = last, n = 0, worst = 0;
    const tick = (t: number) => {
      const dt = t - last; last = t; n++; if (dt > worst) worst = dt;
      if (t - start >= 500 && ref.current) {
        const f = Math.round((n * 1000) / (t - start));
        ref.current.textContent = `${f} fps · ${Math.round(worst)} ms`;
        ref.current.dataset.level = f >= 50 ? "ok" : f >= 30 ? "mid" : "bad";
        start = t; n = 0; worst = 0;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  return on ? <div ref={ref} className="fps-meter" aria-live="off" title="Quadros por segundo · pior quadro do último meio segundo">… fps</div> : null;
}
