// Escolha do motor do pincel (0.17): perfis prontos (Fluido, Carimbo, Firme, Painting) e ajuste fino
// (que vira o perfil "Personalizado"). Só afeta os PRÓXIMOS traços: cada traço guarda o que usou.
import { CURVES, ENGINES, EngineCfg, EngineId, PressureCurve, STABILIZERS, Stabilizer, engineDef, pressureCurve } from "../core/engine";
import { activeEngineCfg, useTool } from "../core/store";

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Gráfico pequeno da curva de pressão. */
function CurveIcon({ c }: { c: PressureCurve }) {
  const d = Array.from({ length: 17 }, (_, i) => { const x = i / 16; return `${i ? "L" : "M"}${(2 + x * 20).toFixed(1)} ${(22 - pressureCurve(x, c) * 20).toFixed(1)}`; }).join("");
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M2 22H22M2 22V2" stroke="currentColor" strokeOpacity=".3" fill="none" /><path d={d} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>;
}

/** Prévia do traço de cada motor (em vez de descrição). */
function EngineStroke({ id }: { id: EngineId }) {
  const wave = (t: number) => 20 - Math.sin(t * Math.PI * 1.6) * 9;
  const pts = Array.from({ length: 25 }, (_, i) => [6 + i * 4.5, wave(i / 24)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  let body;
  if (id === "fluid") {
    // fita lisa que afina nas pontas
    const w = (i: number) => 0.6 + Math.sin((i / 24) * Math.PI) * 2.6;
    const up = pts.map(([x, y], i) => `${x.toFixed(1)} ${(y - w(i)).toFixed(1)}`), dn = pts.map(([x, y], i) => `${x.toFixed(1)} ${(y + w(i)).toFixed(1)}`).reverse();
    body = <path d={`M${up.join("L")}L${dn.join("L")}Z`} fill="currentColor" />;
  } else if (id === "krita") body = <g fill="currentColor">{pts.filter((_, i) => i % 2 === 0).map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.2} opacity={0.55} />)}</g>;
  else if (id === "photoshop") body = <path d={pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${(20 + (y - 20) * 0.35).toFixed(1)}`).join("")} stroke="currentColor" strokeWidth="3.2" fill="none" strokeLinecap="round" />;
  else if (id === "csp") body = <path d={line} stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />;
  else body = <><path d={line} stroke="currentColor" strokeWidth="2" fill="none" strokeDasharray="1 4" strokeLinecap="round" /><circle cx="114" cy="8" r="4" fill="none" stroke="currentColor" /><path d="M114 4v8M110 8h8" stroke="currentColor" /></>;
  return <svg className="engine-stroke" viewBox="0 0 122 40" width="100%" height="30" aria-hidden="true">{body}</svg>;
}

export function setEngine(id: EngineId) {
  const t = useTool.getState();
  if (id === "custom") t.set({ engine: "custom", engineCfg: activeEngineCfg() });
  else t.set({ engine: id });
}

export function EnginePicker({ compact = false }: { compact?: boolean }) {
  const engine = useTool((t) => t.engine);
  useTool((t) => t.engineCfg);
  const cfg = activeEngineCfg();
  const edit = (p: Partial<EngineCfg>) => useTool.getState().set({ engine: "custom", engineCfg: { ...cfg, ...p } });
  if (compact) {
    return (
      <select className="engine-select" value={engine} onChange={(e) => setEngine(e.target.value as EngineId)} aria-label="Motor do pincel" title="Motor do pincel: como o traço segue a mão">
        {ENGINES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        <option value="custom">Personalizado</option>
      </select>
    );
  }
  const def = engine === "custom" ? null : engineDef(engine);
  return (
    <div className="engine">
      <div className="engine-cards" role="radiogroup" aria-label="Motor do pincel">
        {ENGINES.map((e) => (
          <button key={e.id} role="radio" aria-checked={engine === e.id} className={engine === e.id ? "engine-card on" : "engine-card"} onClick={() => setEngine(e.id)} title={e.hint}>
            <EngineStroke id={e.id} /><b>{e.label}</b>
          </button>
        ))}
        <button role="radio" aria-checked={engine === "custom"} className={engine === "custom" ? "engine-card on" : "engine-card"} onClick={() => setEngine("custom")} title="Seus próprios ajustes (mexer em qualquer controle abaixo cria este perfil)">
          <EngineStroke id="custom" /><b>Personalizado</b>
        </button>
      </div>
      {!def && <p className="hint">Ajustes seus. Escolha um perfil acima para voltar a um pronto.</p>}
      <details className="engine-adv">
        <summary>Ajustes do motor</summary>
        <div className="engine-body">
          <div className="row" role="radiogroup" aria-label="Ponta">
            <span className="rowlabel">Ponta</span>
            <button role="radio" aria-checked={cfg.render === "ribbon"} className={cfg.render === "ribbon" ? "chip on" : "chip"} onClick={() => edit({ render: "ribbon" })} title="Contorno vetorial contínuo: o mais liso e leve">Fita (vetor)</button>
            <button role="radio" aria-checked={cfg.render === "dab"} className={cfg.render === "dab" ? "chip on" : "chip"} onClick={() => edit({ render: "dab" })} title="Carimbos com espaçamento, dureza e fluxo">Carimbos</button>
          </div>
          <div className="row" role="radiogroup" aria-label="Estabilizador">
            <span className="rowlabel">Estabilizador</span>
            {STABILIZERS.map((s) => <button key={s.id} role="radio" aria-checked={cfg.stabilizer === s.id} className={cfg.stabilizer === s.id ? "chip on" : "chip"} title={s.hint} onClick={() => edit({ stabilizer: s.id as Stabilizer })}>{s.label}</button>)}
          </div>
          <label className="slider" title="Somado ao controle Estabilizar da barra"><span>Força extra</span><input type="range" min={0} max={1} step={0.05} value={cfg.stabBoost} onChange={(e) => edit({ stabBoost: +e.target.value })} /><output>{pct(cfg.stabBoost)}</output></label>
          <button className={cfg.catchUp ? "chip on" : "chip"} aria-pressed={cfg.catchUp} onClick={() => edit({ catchUp: !cfg.catchUp })} title="Ao soltar, a ponta alcança o cursor (linha de chegada)">Alcançar o cursor ao soltar</button>
          <div className="row" role="radiogroup" aria-label="Curva da pressão">
            <span className="rowlabel">Curva da pressão</span>
            {CURVES.map((c) => <button key={c.id} role="radio" aria-checked={cfg.curve === c.id} className={cfg.curve === c.id ? "chip on curve" : "chip curve"} onClick={() => edit({ curve: c.id })}><CurveIcon c={c.id} />{c.label}</button>)}
          </div>
          <label className="slider" title="A pressão só vale inteira depois de andar esta distância (em larguras do traço). Evita a bolinha ao apoiar a caneta."><span>Entrada suave</span><input type="range" min={0} max={4} step={0.1} value={cfg.rampIn} onChange={(e) => edit({ rampIn: +e.target.value })} /><output>{cfg.rampIn ? `${cfg.rampIn.toFixed(1)}×` : "não"}</output></label>
          <label className="slider" title="Com caneta: negativo = traço rápido fica mais fino (tinta); positivo = mais grosso"><span>Velocidade → espessura</span><input type="range" min={-1} max={1} step={0.05} value={cfg.speedSize} onChange={(e) => edit({ speedSize: +e.target.value })} /><output>{cfg.speedSize > 0.01 ? `+${pct(cfg.speedSize)}` : cfg.speedSize < -0.01 ? `−${pct(-cfg.speedSize)}` : "não"}</output></label>
          <label className="slider" title="Alisa o caminho depois de desenhado"><span>Pós-correção</span><input type="range" min={0} max={1} step={0.05} value={cfg.postSmooth} onChange={(e) => edit({ postSmooth: +e.target.value })} /><output>{pct(cfg.postSmooth)}</output></label>
          {cfg.render === "dab" && <label className="slider" title="Carimbos ficam mais claros com pouca pressão"><span>Pressão → opacidade</span><input type="range" min={0} max={1} step={0.05} value={cfg.pressureOpacity} onChange={(e) => edit({ pressureOpacity: +e.target.value })} /><output>{pct(cfg.pressureOpacity)}</output></label>}
          <p className="hint">O motor vale para os próximos traços; cada traço guarda o que usou. Marca-texto é sempre fita; aerógrafo, lápis, caligrafia e pincel redondo são sempre carimbos.</p>
        </div>
      </details>
    </div>
  );
}
