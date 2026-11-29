// Desenho das réguas (0.22) em coordenadas do MUNDO, com espessura constante na tela. Só lê o modelo.
import type { Graphics } from "pixi.js";
import type { Ruler, Pt } from "../core/rulers";

const COLOR = 0x7b61ff;
const OFF = 0x8a93a6;

export interface View { x0: number; y0: number; x1: number; y1: number; zoom: number }

export function drawRulers(g: Graphics, rulers: Ruler[], active: string | null, v: View, snapAll: boolean, showHidden = false) {
  g.clear();
  const z = v.zoom;
  const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2;
  const diag = Math.hypot(v.x1 - v.x0, v.y1 - v.y0);
  const reach = (p: Pt) => Math.hypot(p.x - cx, p.y - cy) + diag;
  for (const r of rulers) {
    const hidden = r.visible === false;
    if (hidden && !showHidden) continue;
    const on = snapAll && r.snap !== false && !hidden;
    const color = on ? COLOR : OFF;
    const isAct = r.id === active;
    const w = (isAct ? 2 : 1.25) / z;
    const faint = { width: 1 / z, color, alpha: hidden ? 0.1 : showHidden ? 0.28 : 0.16 };
    const strong = { width: w, color, alpha: hidden ? 0.35 : 0.9 };
    const ray = (o: Pt, ang: number, L: number) => g.moveTo(o.x, o.y).lineTo(o.x + Math.cos(ang) * L, o.y + Math.sin(ang) * L);
    const fullLine = (o: Pt, ang: number, L: number) =>
      g.moveTo(o.x - Math.cos(ang) * L, o.y - Math.sin(ang) * L).lineTo(o.x + Math.cos(ang) * L, o.y + Math.sin(ang) * L);
    const ang = Math.atan2(r.b.y - r.a.y, r.b.x - r.a.x);
    switch (r.kind) {
      case "line":
        fullLine(r.a, ang, reach(r.a)); g.stroke(faint);
        g.moveTo(r.a.x, r.a.y).lineTo(r.b.x, r.b.y); g.stroke(strong);
        break;
      case "parallel": {
        // a régua + algumas paralelas para mostrar o "campo"
        const L = reach(r.a), nx = -Math.sin(ang), ny = Math.cos(ang), step = 80 / z;
        for (let k = -6; k <= 6; k++) if (k) fullLine({ x: r.a.x + nx * step * k, y: r.a.y + ny * step * k }, ang, L);
        g.stroke(faint);
        fullLine(r.a, ang, L); g.stroke(strong);
        break;
      }
      case "radial": {
        const L = reach(r.a);
        for (let k = 0; k < 36; k++) ray(r.a, (k / 36) * Math.PI * 2, L);
        g.stroke(faint);
        break;
      }
      case "concentric": {
        const base = Math.max(8 / z, Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y));
        const L = reach(r.a);
        for (let k = 1, n = 0; base * k < L && n < 40; k++, n++) g.circle(r.a.x, r.a.y, base * k);
        g.stroke(faint);
        g.circle(r.a.x, r.a.y, base); g.stroke(strong);
        break;
      }
      case "symmetry": {
        const n = Math.max(2, r.count ?? 2), L = reach(r.a);
        if (n === 2) fullLine(r.a, ang, L);
        else if (r.mirror !== false) for (let k = 0; k < n; k++) fullLine(r.a, ang + (k * Math.PI) / n, L);
        else for (let k = 0; k < n; k++) ray(r.a, ang + (k * 2 * Math.PI) / n, L);
        g.stroke(strong);
        break;
      }
      case "perspective": {
        const vps = [r.a, ...(r.points !== 1 ? [r.b] : []), ...(r.points === 3 && r.c ? [r.c] : [])];
        for (const vp of vps) { const L = reach(vp); for (let k = 0; k < 20; k++) ray(vp, (k / 20) * Math.PI * 2, L); }
        g.stroke(faint);
        // linha do horizonte (1º–2º ponto; com 1 ponto, horizontal pelo ponto)
        if (r.points === 1) fullLine(r.a, 0, reach(r.a)); else fullLine(r.a, ang, reach(r.a));
        g.stroke(strong);
        break;
      }
    }
    // alças
    const hs: Pt[] = r.kind === "radial" ? [r.a] : r.kind === "perspective" ? [r.a, ...(r.points !== 1 ? [r.b] : []), ...(r.points === 3 && r.c ? [r.c] : [])] : [r.a, r.b];
    const hr = (isAct ? 7 : 5.5) / z;
    for (const h of hs) g.circle(h.x, h.y, hr);
    g.fill({ color: 0xffffff, alpha: 0.95 });
    for (const h of hs) g.circle(h.x, h.y, hr);
    g.stroke({ width: 1.5 / z, color, alpha: 1 });
  }
}
