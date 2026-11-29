// Dicas de verdade para a interface inteira (0.29). O `title` nativo demora, não mostra o atalho com destaque e some no
// toque/teclado; aqui um único ouvinte global pega qualquer elemento com `title` (ou `data-tip`), guarda o texto em
// `data-tip` (para o balão nativo não aparecer junto) e mostra um balão próprio: com o mouse depois de uma pausa curta,
// com o teclado (foco visível) na hora. O atalho no fim do texto — "Desfazer (Ctrl+Z)" — vira um <kbd>.
// Nada muda nos componentes: continuam escrevendo `title="…"`.
import { useEffect, useRef, useState } from "react";

interface Tip { text: string; kbd: string; x: number; y: number; side: "below" | "above" | "right" | "left" }

const DELAY = 450;   // ms até a primeira dica
const WARM = 400;    // depois de uma dica, a próxima aparece na hora se o ponteiro andar rápido entre botões
const SKIP = ".canvas, .canvas-host, [data-no-tip], textarea, [contenteditable='true']";
const SHORTCUT = /^\s*(.*?)\s*\(([^()]{1,24})\)\s*$/;

/** Separa "Rótulo (Ctrl+K)" em rótulo + atalho. Parênteses que não parecem atalho ficam no texto. */
export function splitShortcut(text: string): { label: string; kbd: string } {
  const m = SHORTCUT.exec(text);
  if (!m) return { label: text, kbd: "" };
  const k = m[2].trim();
  const looksKey = /^[A-Za-z0-9+⌘⌥⇧\-[\]\\/.,;=`' ]+$/.test(k) && (k.includes("+") || k.length <= 3 || /^F\d{1,2}$/.test(k) || /^(Tab|Esc|Enter|Delete|Del|Espaço|Space|PageUp|PageDown|Home|End)$/i.test(k));
  return looksKey && m[1] ? { label: m[1], kbd: k } : { label: text, kbd: "" };
}

/** Pega o texto da dica e tira o `title` (o navegador mostraria o balão nativo junto). */
function claim(el: HTMLElement): string {
  const t = el.getAttribute("title");
  if (t) {
    el.dataset.tip = t;
    el.removeAttribute("title");
    // sem texto visível e sem nome acessível: o título era o nome; não pode sumir para leitores de tela
    if (!el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby") && !(el.textContent ?? "").trim()) el.setAttribute("aria-label", t);
  }
  return el.dataset.tip ?? "";
}

function place(el: HTMLElement): Pick<Tip, "x" | "y" | "side"> {
  const r = el.getBoundingClientRect();
  const vertical = !!el.closest(".vbar, .bars-side, .dock-icons, .rail");
  if (vertical && r.top < innerHeight - 40) {
    const right = r.right + 260 < innerWidth;
    return { x: right ? r.right + 8 : r.left - 8, y: r.top + r.height / 2, side: right ? "right" : "left" };
  }
  const below = r.bottom + 48 < innerHeight;
  return { x: r.left + r.width / 2, y: below ? r.bottom + 6 : r.top - 6, side: below ? "below" : "above" };
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    let timer = 0, cur: HTMLElement | null = null, lastHide = 0, shown = false;
    const hide = () => {
      window.clearTimeout(timer);
      if (cur) cur.removeAttribute("aria-describedby");
      if (shown) lastHide = performance.now();
      cur = null;
      shown = false;
      setTip(null);
    };
    const show = (el: HTMLElement) => {
      const text = claim(el);
      if (!text || !el.isConnected) return;
      const { label, kbd } = splitShortcut(text);
      if (el.getAttribute("aria-label") !== text) el.setAttribute("aria-describedby", "hm-tooltip");
      shown = true;
      setTip({ text: label, kbd, ...place(el) });
    };
    const target = (n: EventTarget | null) => {
      const el = (n as HTMLElement | null)?.closest?.<HTMLElement>("[title], [data-tip]");
      return el && !el.closest(SKIP) ? el : null;
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      const el = target(e.target);
      if (el === cur) return;
      const warm = shown || performance.now() - lastHide < WARM;
      hide();
      if (!el) return;
      cur = el;
      claim(el);
      timer = window.setTimeout(() => cur === el && show(el), warm ? 0 : DELAY);
    };
    const out = (e: PointerEvent) => {
      if (!cur) return;
      const to = e.relatedTarget as Node | null;
      if (to && cur.contains(to)) return;
      hide();
    };
    const focus = (e: FocusEvent) => {
      const el = target(e.target);
      if (!el) return;
      let visible = false;
      try { visible = el.matches(":focus-visible"); } catch { /* navegador antigo */ }
      if (!visible) return;
      hide();
      cur = el;
      show(el);
    };
    const blur = () => { if (cur) hide(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && cur) hide(); };
    document.addEventListener("pointerover", over, true);
    document.addEventListener("pointerout", out, true);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("wheel", hide, { capture: true, passive: true });
    document.addEventListener("focusin", focus, true);
    document.addEventListener("focusout", blur, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", hide);
    return () => {
      hide();
      document.removeEventListener("pointerover", over, true);
      document.removeEventListener("pointerout", out, true);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("wheel", hide, true);
      document.removeEventListener("focusin", focus, true);
      document.removeEventListener("focusout", blur, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  // mantém o balão dentro da janela (só dá para medir depois de desenhado)
  useEffect(() => {
    if (!tip || !box.current) { setShift(0); return; }
    const r = box.current.getBoundingClientRect();
    const d = r.left < 8 ? 8 - r.left : r.right > innerWidth - 8 ? innerWidth - 8 - r.right : 0;
    setShift((s) => (Math.abs(s - d) > 0.5 ? s + d : s));
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={box} id="hm-tooltip" role="tooltip" className={`hm-tip ${tip.side}`} style={{ left: tip.x + shift, top: tip.y }}>
      <span>{tip.text}</span>{tip.kbd && <kbd>{tip.kbd}</kbd>}
    </div>
  );
}
