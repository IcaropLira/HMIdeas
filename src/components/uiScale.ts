// Escala da interface (0.30, Configurações → Aparência). No app de computador usa o zoom do próprio webview (tudo escala
// junto, como o Ctrl +/− de um navegador). No navegador e no Android, aplica `zoom` no <html> e corrige as coordenadas
// que o motor devolve na escala da TELA (clientX, getBoundingClientRect, innerWidth…) para a escala do CSS — assim
// posições de menus, arrastes e o desenho continuam batendo com o ponteiro. Em 100% nada é alterado.
import { isTauri } from "../core/updater";
import { activeRenderer } from "../render/sceneRegistry";

let S = 1;
let patched = false;

const isAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
/** Zoom nativo do webview (Tauri no computador). */
const nativeZoom = () => isTauri() && !isAndroid();

function wrapGetter(proto: object, key: string, fn: (v: number) => number) {
  const d = Object.getOwnPropertyDescriptor(proto, key);
  if (!d?.get) return;
  const get = d.get;
  Object.defineProperty(proto, key, { ...d, get(this: unknown) { const v = get.call(this) as number; return S === 1 ? v : fn(v); } });
}

function install() {
  if (patched || typeof window === "undefined") return;
  patched = true;
  const div = (v: number) => v / S;
  for (const k of ["clientX", "clientY", "pageX", "pageY", "x", "y", "offsetX", "offsetY", "screenX", "screenY"]) wrapGetter(MouseEvent.prototype, k, div);
  if (typeof Touch !== "undefined") for (const k of ["clientX", "clientY", "pageX", "pageY"]) wrapGetter(Touch.prototype, k, div);
  for (const k of ["innerWidth", "innerHeight"]) {
    const d = Object.getOwnPropertyDescriptor(window, k);
    if (d?.get) { const g = d.get; Object.defineProperty(window, k, { configurable: true, enumerable: true, get: () => { const v = g.call(window) as number; return S === 1 ? v : v / S; }, set: d.set }); }
  }
  const dprD = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
  if (dprD?.get) { const g = dprD.get; Object.defineProperty(window, "devicePixelRatio", { configurable: true, enumerable: true, get: () => (g.call(window) as number) * S, set: dprD.set }); }
  const scaleRect = (r: DOMRect) => (S === 1 ? r : new DOMRect(r.x / S, r.y / S, r.width / S, r.height / S));
  for (const proto of [Element.prototype, Range.prototype] as { getBoundingClientRect(): DOMRect; getClientRects(): DOMRectList }[]) {
    const gb = proto.getBoundingClientRect, gc = proto.getClientRects;
    proto.getBoundingClientRect = function (this: Element) { return scaleRect(gb.call(this)); };
    proto.getClientRects = function (this: Element) {
      const list = gc.call(this);
      if (S === 1) return list;
      const out = Array.from(list, scaleRect) as unknown as DOMRectList;
      (out as unknown as { item: (i: number) => DOMRect | null }).item = (i: number) => (out as unknown as DOMRect[])[i] ?? null;
      return out;
    };
  }
  const efp = document.elementFromPoint.bind(document), efps = document.elementsFromPoint.bind(document);
  document.elementFromPoint = (x: number, y: number) => efp(x * S, y * S);
  document.elementsFromPoint = (x: number, y: number) => efps(x * S, y * S);
}

/** Aplica a escala (0.6–2). */
export function applyUiScale(scale: number) {
  if (typeof document === "undefined") return;
  const next = Math.max(0.6, Math.min(2, Math.round(scale * 100) / 100 || 1));
  if (nativeZoom()) {
    void import("@tauri-apps/api/webview").then((m) => m.getCurrentWebview().setZoom(next)).catch(() => undefined);
    return;
  }
  if (next === S) return;
  if (next !== 1) install();
  S = next;
  const el = document.documentElement;
  el.style.setProperty("zoom", next === 1 ? "" : String(next));
  el.style.setProperty("--vw1", next === 1 ? "" : `calc(1vw / ${next})`);
  el.style.setProperty("--vh1", next === 1 ? "" : `calc(1vh / ${next})`);
  // o quadro: resolução nova (nítido na escala) e tamanho recalculado
  const r = activeRenderer() as unknown as { app?: { renderer?: { resolution: number } } } | null;
  if (r?.app?.renderer) r.app.renderer.resolution = window.devicePixelRatio || 1;
  window.dispatchEvent(new Event("resize"));
}

export const uiScaleIsNative = nativeZoom;
