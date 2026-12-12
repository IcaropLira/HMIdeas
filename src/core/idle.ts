// Trabalho pesado fora da hora do traço (0.34): gravar o caderno, tirar cópia de segurança… só depois que a caneta/dedo/mouse
// subir e o navegador estiver ocioso. Gravar o documento inteiro no meio do traço era um dos motivos dos "engasgos".

const down = new Set<number>();
let watching = false;

/** Começa a acompanhar os ponteiros apertados (uma vez, na partida). */
export function initIdleWatch(): () => void {
  if (watching || typeof window === "undefined") return () => undefined;
  watching = true;
  const on = (e: PointerEvent) => down.add(e.pointerId);
  const off = (e: PointerEvent) => down.delete(e.pointerId);
  const clear = () => down.clear();
  window.addEventListener("pointerdown", on, true);
  window.addEventListener("pointerup", off, true);
  window.addEventListener("pointercancel", off, true);
  window.addEventListener("blur", clear);
  return () => {
    watching = false;
    window.removeEventListener("pointerdown", on, true);
    window.removeEventListener("pointerup", off, true);
    window.removeEventListener("pointercancel", off, true);
    window.removeEventListener("blur", clear);
  };
}

/** Algum ponteiro está apertado (desenhando, arrastando)? */
export const pointerBusy = () => down.size > 0;

type IdleWin = { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

/**
 * Roda `fn` quando nenhum ponteiro estiver apertado E o navegador estiver ocioso (no máximo `maxWait` ms depois de liberado).
 * Devolve a função que cancela.
 */
export function whenIdle(fn: () => void, maxWait = 3000): () => void {
  let cancelled = false, timer: ReturnType<typeof setTimeout> | undefined, idle: number | undefined;
  const w = (typeof window === "undefined" ? {} : window) as IdleWin;
  const tryRun = () => {
    if (cancelled) return;
    if (pointerBusy()) { timer = setTimeout(tryRun, 250); return; }
    if (w.requestIdleCallback) idle = w.requestIdleCallback(() => { if (!cancelled) { if (pointerBusy()) tryRun(); else fn(); } }, { timeout: maxWait });
    else timer = setTimeout(() => { if (!cancelled) fn(); }, 30);
  };
  tryRun();
  return () => { cancelled = true; clearTimeout(timer); if (idle !== undefined) w.cancelIdleCallback?.(idle); };
}
