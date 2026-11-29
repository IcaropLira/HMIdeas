// Blocos novos da 0.30: contador, contagem regressiva, humor da semana, orçamento, votação, paleta de cores e storyboard.
import { defineBlock } from "../def";
import { BField, BLOCK_COLORS, INK, LH, LINE, MUTED, SOFT, arr, cardBg, contentBody, contentItems, linesFit, mix, num, onColor, oneOf, para, str, strs, wrap } from "../kit";
import { Pair } from "../types";

const pairs = (v: unknown, max: number, len = 200): Pair[] =>
  arr(v, max, (x) => ({ a: str((x as { a?: unknown })?.a, "", len), b: str((x as { b?: unknown })?.b, "", len) }));

// ---------------- contador ----------------
export const COUNTER_ICONS = ["", "💧", "📖", "🏋️", "☕", "🚶", "🍎", "💊", "✏️", "⭐", "🎯", "🧘"];
export const counter = defineBlock({
  kind: "counter", label: "Contador", hint: "Número com + e − (copos de água, páginas, treinos…)", behavior: "estruturado",
  make: () => ({ kind: "counter", title: "Contador", value: 0, goal: 10, step: 1, unit: "", icon: "🎯", color: BLOCK_COLORS[0] }),
  size: () => ({ w: 260, h: 170 }),
  clean: (r, color) => ({
    kind: "counter", title: str(r.title, "", 120), value: num(r.value, 0, -999999, 999999), goal: Math.round(num(r.goal, 0, 0, 999999)),
    step: num(r.step, 1, 0.01, 10000), unit: str(r.unit, "", 30), icon: str(r.icon, "", 8), color,
  }),
  draw(s, w, h, m, p) {
    cardBg(p, w, h, 16);
    p.texts.push({ x: 16, y: 14, text: (s.icon ? s.icon + "  " : "") + s.title, size: 14, color: INK, bold: true });
    const v = Math.round(s.value * 100) / 100;
    const big = String(v).replace(".", ",");
    p.texts.push({ x: w / 2, y: 40, text: big, size: 40, color: s.color, bold: true, align: "center" });
    const sub = s.goal ? `de ${s.goal}${s.unit ? " " + s.unit : ""}` : s.unit;
    if (sub) p.texts.push({ x: w / 2, y: 92, text: sub, size: 12, color: SOFT, align: "center" });
    // meta pequena = ícones que enchem (copos); meta grande = barra
    const by = h - 46;
    if (s.goal > 0 && s.goal <= 12 && s.icon) {
      const gap = Math.min(22, (w - 120) / s.goal), x0 = w / 2 - (gap * (s.goal - 1)) / 2;
      for (let i = 0; i < s.goal; i++) p.texts.push({ x: x0 + gap * i, y: by + 8, text: s.icon, size: 13, color: INK, alpha: i < v ? 1 : 0.22, align: "center" });
    } else if (s.goal > 0) {
      const k = Math.max(0, Math.min(1, v / s.goal));
      p.rects.push({ x: 64, y: by + 12, w: w - 128, h: 8, r: 4, fill: mix(s.color, 0.85) });
      if (k > 0) p.rects.push({ x: 64, y: by + 12, w: Math.max(8, (w - 128) * k), h: 8, r: 4, fill: k >= 1 ? "#2E9B5F" : s.color });
    }
    // botões − e +
    for (const [i, x, t] of [[0, 30, "−"], [1, w - 30, "+"]] as const) {
      p.circles.push({ x, y: by + 16, r: 17, fill: i ? s.color : mix(s.color, 0.85) });
      p.texts.push({ x, y: by + 3, text: t, size: 22, color: i ? onColor(s.color) : mix(s.color, -0.3), bold: true, align: "center" });
      p.hits.push({ action: i ? "inc" : "dec", index: 0, x: x - 20, y: by - 4, w: 40, h: 40 });
    }
    void m;
  },
  tap(s, hit) {
    const r = (x: number) => Math.round(x * 100) / 100;
    if (hit.action === "inc") return { ...s, value: r(Math.min(999999, s.value + s.step)) };
    if (hit.action === "dec") return { ...s, value: r(Math.max(0, s.value - s.step)) };
    return s;
  },
  fields: (s, w) => [{ key: "title", x: 16 + (s.icon ? 26 : 0), y: 12, w: w - 32 - (s.icon ? 26 : 0), h: 22, size: 14, bold: true, color: INK, bg: "#FFFFFF", multiline: false }],
  form: [
    { t: "text", key: "title", label: "Título" }, { t: "icon", key: "icon", label: "Ícone", options: COUNTER_ICONS },
    { t: "number", key: "value", label: "Valor", min: 0 }, { t: "number", key: "goal", label: "Meta (0 = sem meta)", min: 0 },
    { t: "number", key: "step", label: "Passo", min: 0.01, step: 0.5 }, { t: "text", key: "unit", label: "Unidade", ph: "copos, páginas, km…" },
  ],
  text: (s) => `${s.title}: ${s.value}${s.goal ? "/" + s.goal : ""}${s.unit ? " " + s.unit : ""}`,
  toContent: (s) => ({ title: s.title, text: `${s.value}${s.goal ? "/" + s.goal : ""}${s.unit ? " " + s.unit : ""}` }),
  fromContent: (c, color) => ({ kind: "counter", title: c.title || contentItems(c)[0] || "Contador", value: 0, goal: 10, step: 1, unit: "", icon: "🎯", color }),
});

// ---------------- contagem regressiva ----------------
/** "2026-12-25" ou "25/12/2026" → dia em UTC (ms), ou null. */
export function parseDay(t: string): number | null {
  const iso = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(t), br = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(t);
  const [y, mo, d] = iso ? [+iso[1], +iso[2], +iso[3]] : br ? [+br[3], +br[2], +br[1]] : [0, 0, 0];
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, mo - 1, d);
  return new Date(ms).getUTCDate() === d ? ms : null;
}
const today = () => { const n = new Date(); return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()); };
/** Dias de hoje até a data (negativo = já passou). */
export const daysUntil = (t: string, now = today()) => { const d = parseDay(t); return d === null ? null : Math.round((d - now) / 86400000); };
const isoIn = (days: number) => new Date(today() + days * 86400000).toISOString().slice(0, 10);
const brDate = (t: string) => { const d = parseDay(t); if (d === null) return t; const x = new Date(d); return `${String(x.getUTCDate()).padStart(2, "0")}/${String(x.getUTCMonth() + 1).padStart(2, "0")}/${x.getUTCFullYear()}`; };

export const countdown = defineBlock({
  kind: "countdown", label: "Contagem regressiva", hint: "Quantos dias faltam para uma data (prova, viagem, entrega)", behavior: "estruturado",
  make: () => ({ kind: "countdown", title: "Prova final", date: isoIn(30), note: "Revisar capítulos 1 a 5.", color: BLOCK_COLORS[1] }),
  size: () => ({ w: 260, h: 180 }),
  clean: (r, color) => ({ kind: "countdown", title: str(r.title, "", 120), date: str(r.date, "", 20), note: str(r.note, "", 400), color }),
  draw(s, w, h, m, p) {
    cardBg(p, w, h, 16);
    p.rects.push({ x: 0, y: 0, w, h: 40, r: 16, fill: s.color }, { x: 0, y: 24, w, h: 16, r: 0, fill: s.color });
    p.texts.push({ x: 16, y: 11, text: s.title || "Contagem regressiva", size: 14, color: onColor(s.color), bold: true });
    const d = daysUntil(s.date);
    if (d === null) {
      p.texts.push({ x: w / 2, y: 66, text: "Escolha uma data", size: 15, color: MUTED, align: "center" });
    } else {
      const big = d === 0 ? "Hoje!" : String(Math.abs(d));
      p.texts.push({ x: w / 2, y: 50, text: big, size: d === 0 ? 34 : 44, color: d < 0 ? MUTED : s.color, bold: true, align: "center" });
      const lbl = d === 0 ? "é hoje" : d > 0 ? (d === 1 ? "dia para" : "dias para") : (d === -1 ? "dia desde" : "dias desde");
      p.texts.push({ x: w / 2, y: 104, text: `${lbl} ${brDate(s.date)}`, size: 12, color: SOFT, align: "center" });
    }
    if (s.note) para(p, wrap(s.note, w - 32, 12, m), 16, 126, 12, SOFT, { italic: true, align: "left" }, linesFit(h - 134, 12));
  },
  fields: (s, w, h) => [
    { key: "title", x: 16, y: 9, w: w - 32, h: 22, size: 14, bold: true, color: onColor(s.color), bg: s.color, multiline: false },
    { key: "note", x: 16, y: 126, w: w - 32, h: Math.max(18, h - 134), size: 12, italic: true, color: SOFT, bg: "#FFFFFF", multiline: true },
  ] as BField[],
  form: [{ t: "text", key: "title", label: "Evento" }, { t: "text", key: "date", label: "Data", ph: "AAAA-MM-DD ou DD/MM/AAAA" }, { t: "area", key: "note", label: "Nota", rows: 2 }],
  text: (s) => `${s.title} — ${brDate(s.date)}${s.note ? "\n" + s.note : ""}`,
  toContent: (s) => ({ title: s.title, text: [brDate(s.date), s.note].filter(Boolean).join("\n") }),
  fromContent: (c, color) => ({ kind: "countdown", title: c.title ?? "", date: isoIn(30), note: contentBody(c), color }),
});

// ---------------- humor ----------------
export const MOODS = [["😄", "Ótimo"], ["🙂", "Bem"], ["😐", "Normal"], ["😕", "Mal"], ["😢", "Péssimo"]] as const;
const MOOD_COLORS = ["#2E9B5F", "#7BB662", "#C9A227", "#E07B39", "#D2453A"];
export const mood = defineBlock({
  kind: "mood", label: "Humor da semana", hint: "Toque em cada dia para escolher como foi", behavior: "estruturado",
  make: () => ({ kind: "mood", title: "Como me senti", days: ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"], moods: [1, 0, 2, -1, -1, -1, -1], color: BLOCK_COLORS[4] }),
  size: (s) => ({ w: Math.max(260, 30 + s.days.length * 54), h: 150 }),
  clean: (r, color) => {
    const days = strs(r.days, 31, 12);
    const moods = days.map((_, i) => Math.round(num(Array.isArray(r.moods) ? r.moods[i] : -1, -1, -1, 4)));
    return { kind: "mood", title: str(r.title, "", 120), days, moods, color };
  },
  draw(s, w, h, _m, p) {
    cardBg(p, w, h, 16);
    p.texts.push({ x: 16, y: 14, text: s.title, size: 15, color: INK, bold: true });
    const n = Math.max(1, s.days.length), cw = (w - 24) / n, cy = 74;
    s.days.forEach((d, i) => {
      const cx = 12 + cw * (i + 0.5), k = s.moods[i] ?? -1, r = Math.min(20, cw / 2 - 3);
      p.circles.push({ x: cx, y: cy, r, fill: k < 0 ? "#F3F5F9" : mix(MOOD_COLORS[k], 0.8), stroke: k < 0 ? LINE : MOOD_COLORS[k], sw: 1.5 });
      p.texts.push({ x: cx, y: cy - r * 0.62, text: k < 0 ? "+" : MOODS[k][0], size: k < 0 ? r * 0.9 : r * 1.1, color: k < 0 ? MUTED : INK, align: "center" });
      p.texts.push({ x: cx, y: cy + r + 8, text: d, size: 11, color: SOFT, bold: true, align: "center" });
      p.hits.push({ action: "mood", index: i, x: cx - cw / 2, y: cy - r - 6, w: cw, h: r * 2 + 30 });
    });
    const set = s.moods.filter((k) => k >= 0);
    if (set.length && h > 136) {
      const avg = Math.round(set.reduce((a, b) => a + b, 0) / set.length);
      p.texts.push({ x: 16, y: h - 24, text: `Média: ${MOODS[avg][0]} ${MOODS[avg][1]}`, size: 11, color: SOFT });
    }
  },
  tap: (s, hit) => (hit.action === "mood" ? { ...s, moods: s.moods.map((k, i) => (i === hit.index ? (k >= 4 ? -1 : k + 1) : k)) } : s),
  fields: (_s, w) => [{ key: "title", x: 16, y: 12, w: w - 32, h: 22, size: 15, bold: true, color: INK, bg: "#FFFFFF", multiline: false }],
  form: [{ t: "text", key: "title", label: "Título" }, { t: "lines", key: "days", label: "Dias", add: "+ Dia" }],
  text: (s) => `${s.title}\n${s.days.map((d, i) => `${d}: ${s.moods[i] >= 0 ? MOODS[s.moods[i]][1] : "—"}`).join("\n")}`,
  toContent: (s) => ({ title: s.title, items: s.days.map((d, i) => ({ text: d, sub: s.moods[i] >= 0 ? MOODS[s.moods[i]][1] : "" })) }),
  fromContent: (c, color) => ({ kind: "mood", title: c.title ?? "Humor", days: ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"], moods: [-1, -1, -1, -1, -1, -1, -1], color }),
  resize: (prev, next, w, h) => (prev.days.length !== next.days.length ? { w: Math.max(260, 30 + next.days.length * 54), h } : { w, h }),
});

// ---------------- orçamento ----------------
/** "1.200,50", "-45,9", "R$ 30" ou "12.5" → número (0 quando não dá para ler). */
export function parseMoney(t: string): number {
  let s = t.replace(/[^\d,.\-+]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : 0;
}
export function fmtMoney(v: number): string {
  const neg = v < 0, c = Math.round(Math.abs(v) * 100);
  const int = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "−" : ""}${int},${String(c % 100).padStart(2, "0")}`;
}
const ROW = 26;
export const budget = defineBlock({
  kind: "budget", label: "Orçamento", hint: "Entradas e gastos com total automático (negativo = gasto)", behavior: "estruturado",
  make: () => ({ kind: "budget", title: "Orçamento do mês", currency: "R$", color: BLOCK_COLORS[2], items: [{ a: "Salário", b: "3.000,00" }, { a: "Aluguel", b: "-1.200,00" }, { a: "Mercado", b: "-650,00" }, { a: "Transporte", b: "-180,00" }] }),
  size: (s) => ({ w: 320, h: 104 + s.items.length * ROW }),
  minH: (s) => 104 + s.items.length * ROW,
  clean: (r, color) => ({ kind: "budget", title: str(r.title, "", 120), currency: str(r.currency, "R$", 6), items: pairs(r.items, 60, 80), color }),
  draw(s, w, h, _m, p) {
    cardBg(p, w, h, 14);
    p.rects.push({ x: 0, y: 0, w, h: 6, r: 3, fill: s.color });
    p.texts.push({ x: 16, y: 18, text: s.title, size: 15, color: INK, bold: true });
    let y = 48, tot = 0, inc = 0, out = 0;
    s.items.forEach((it, i) => {
      const v = parseMoney(it.b);
      tot += v; if (v >= 0) inc += v; else out += v;
      if (i % 2 === 0) p.rects.push({ x: 8, y: y - 4, w: w - 16, h: ROW, r: 6, fill: "#F6F8FB" });
      p.texts.push({ x: 16, y, text: it.a || "—", size: 13, color: INK });
      p.texts.push({ x: w - 16, y, text: `${s.currency} ${fmtMoney(v)}`.trim(), size: 13, color: v < 0 ? "#B23A30" : "#23784A", align: "right" });
      y += ROW;
    });
    p.lines.push({ pts: [{ x: 16, y: y + 2 }, { x: w - 16, y: y + 2 }], color: LINE, width: 1.2 });
    p.texts.push({ x: 16, y: y + 10, text: "Saldo", size: 14, color: INK, bold: true });
    p.texts.push({ x: w - 16, y: y + 10, text: `${s.currency} ${fmtMoney(tot)}`.trim(), size: 15, color: tot < 0 ? "#B23A30" : s.color, bold: true, align: "right" });
    if (y + 34 < h - 4) p.texts.push({ x: 16, y: y + 32, text: `Entradas ${fmtMoney(inc)} · Gastos ${fmtMoney(-out)}`, size: 10.5, color: MUTED });
  },
  fields(s, w) {
    const f: BField[] = [{ key: "title", x: 16, y: 16, w: w - 32, h: 22, size: 15, bold: true, color: INK, bg: "#FFFFFF", multiline: false }];
    s.items.forEach((_, i) => {
      const y = 48 + i * ROW;
      f.push({ key: `items.${i}.a`, x: 16, y: y - 2, w: w * 0.55 - 16, h: 20, size: 13, color: INK, bg: "#FFFFFF", multiline: false });
      f.push({ key: `items.${i}.b`, x: w * 0.55 + 4, y: y - 2, w: w * 0.45 - 20, h: 20, size: 13, color: INK, bg: "#FFFFFF", align: "right", multiline: false });
    });
    return f;
  },
  form: [{ t: "text", key: "title", label: "Título" }, { t: "text", key: "currency", label: "Moeda" }, { t: "pairs", key: "items", label: "Linhas (gasto com −)", a: ["a", "Item"], b: ["b", "Valor"], add: "+ Linha" }],
  text: (s) => `${s.title}\n${s.items.map((x) => `${x.a}: ${x.b}`).join("\n")}\nSaldo: ${fmtMoney(s.items.reduce((a, x) => a + parseMoney(x.b), 0))}`,
  toContent: (s) => ({ title: s.title, items: s.items.map((x) => ({ text: x.a, sub: x.b })) }),
  fromContent: (c, color) => ({ kind: "budget", title: c.title ?? "Orçamento", currency: "R$", color, items: (c.items ?? contentItems(c).map((text) => ({ text, sub: "" }))).map((i) => ({ a: i.text, b: i.sub ?? "" })) }),
  resize: (prev, next, w, h) => (prev.items.length !== next.items.length ? { w, h: Math.max(h + (next.items.length - prev.items.length) * ROW, 104 + next.items.length * ROW) } : { w, h }),
});

// ---------------- votação ----------------
const OPT_H = 34;
export const poll = defineBlock({
  kind: "poll", label: "Votação", hint: "Toque numa opção para votar; o resultado aparece na hora", behavior: "estruturado",
  make: () => ({ kind: "poll", question: "Qual tema para o próximo trabalho?", options: ["Energia solar", "Reciclagem", "Água"], votes: [0, 0, 0], color: BLOCK_COLORS[5] }),
  size: (s) => ({ w: 320, h: 86 + s.options.length * OPT_H }),
  minH: (s) => 86 + s.options.length * OPT_H,
  clean: (r, color) => {
    const options = strs(r.options, 12, 120);
    return { kind: "poll", question: str(r.question, "", 300), options, votes: options.map((_, i) => Math.round(num(Array.isArray(r.votes) ? r.votes[i] : 0, 0, 0, 99999))), color };
  },
  draw(s, w, h, m, p) {
    cardBg(p, w, h, 14);
    const ql = para(p, wrap(s.question, w - 32, 15, m, "sans", true), 16, 14, 15, INK, { bold: true }, 2);
    const total = s.votes.reduce((a, b) => a + b, 0), max = Math.max(1, ...s.votes);
    let y = 22 + ql;
    s.options.forEach((o, i) => {
      const v = s.votes[i] ?? 0, k = total ? v / total : 0, lead = total > 0 && v === max;
      p.rects.push({ x: 14, y, w: w - 28, h: OPT_H - 6, r: 8, fill: "#F3F5F9", stroke: lead ? s.color : LINE, sw: lead ? 1.6 : 1 });
      if (v) p.rects.push({ x: 14, y, w: Math.max(10, (w - 28) * k), h: OPT_H - 6, r: 8, fill: mix(s.color, lead ? 0.6 : 0.8) });
      p.texts.push({ x: 26, y: y + 7, text: o, size: 13, color: INK, bold: lead });
      p.texts.push({ x: w - 26, y: y + 7, text: total ? `${Math.round(k * 100)}% · ${v}` : "", size: 12, color: SOFT, align: "right" });
      p.hits.push({ action: "vote", index: i, x: 14, y, w: w - 28, h: OPT_H - 6 });
      y += OPT_H;
    });
    if (y + 10 < h - 6) {
      p.texts.push({ x: 16, y: y + 6, text: total ? `${total} ${total === 1 ? "voto" : "votos"}` : "Toque numa opção para votar", size: 11, color: MUTED });
      if (total) { p.texts.push({ x: w - 16, y: y + 6, text: "Zerar", size: 11, color: s.color, bold: true, align: "right" }); p.hits.push({ action: "reset", index: 0, x: w - 64, y: y, w: 52, h: 24 }); }
    }
  },
  tap(s, hit) {
    if (hit.action === "vote") return { ...s, votes: s.votes.map((v, i) => (i === hit.index ? v + 1 : v)) };
    if (hit.action === "reset") return { ...s, votes: s.votes.map(() => 0) };
    return s;
  },
  fields: (s, w, _h, m) => [{ key: "question", x: 16, y: 14, w: w - 32, h: Math.min(2, wrap(s.question || "M", w - 32, 15, m, "sans", true).length) * 15 * LH, size: 15, bold: true, color: INK, bg: "#FFFFFF", multiline: true }],
  form: [{ t: "area", key: "question", label: "Pergunta", rows: 2 }, { t: "lines", key: "options", label: "Opções", add: "+ Opção" }],
  text: (s) => `${s.question}\n${s.options.map((o, i) => `- ${o}: ${s.votes[i] ?? 0}`).join("\n")}`,
  toContent: (s) => ({ title: s.question, items: s.options.map((o, i) => ({ text: o, sub: String(s.votes[i] ?? 0) })) }),
  fromContent: (c, color) => { const options = contentItems(c).slice(0, 12); return { kind: "poll", question: c.title ?? "Pergunta", options, votes: options.map(() => 0), color }; },
  resize: (prev, next, w, h) => (prev.options.length !== next.options.length ? { w, h: Math.max(86 + next.options.length * OPT_H, h + (next.options.length - prev.options.length) * OPT_H) } : { w, h }),
});

// ---------------- paleta de cores ----------------
/** "#abc", "abc", "#AABBCC" → "#aabbcc" (ou null). */
export function normHex(t: string): string | null {
  const s = t.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) return "#" + s.split("").map((c) => c + c).join("").toLowerCase();
  if (/^[0-9a-f]{6}$/i.test(s)) return "#" + s.toLowerCase();
  return null;
}
const SW_PER_ROW = 5;
export const palette = defineBlock({
  kind: "palette", label: "Paleta de cores", hint: "Amostras com código hex e nome, para pintar e criar", behavior: "livre",
  make: () => ({ kind: "palette", title: "Paleta", color: BLOCK_COLORS[7], items: [{ a: "#264653", b: "Petróleo" }, { a: "#2a9d8f", b: "Verde-água" }, { a: "#e9c46a", b: "Areia" }, { a: "#f4a261", b: "Pêssego" }, { a: "#e76f51", b: "Terracota" }] }),
  size: (s) => ({ w: 380, h: 56 + Math.max(1, Math.ceil(s.items.length / SW_PER_ROW)) * 112 }),
  minH: (s) => 56 + Math.max(1, Math.ceil(s.items.length / SW_PER_ROW)) * 112,
  clean: (r, color) => ({ kind: "palette", title: str(r.title, "", 120), color, items: pairs(r.items, 30, 40).map((x) => ({ a: normHex(x.a) ?? "#cccccc", b: x.b })) }),
  draw(s, w, h, m, p) {
    cardBg(p, w, h, 14);
    p.texts.push({ x: 16, y: 14, text: s.title, size: 15, color: INK, bold: true });
    const n = Math.min(SW_PER_ROW, Math.max(1, s.items.length)), cw = (w - 24) / n, sw = Math.min(cw - 10, 74);
    s.items.forEach((it, i) => {
      const row = Math.floor(i / SW_PER_ROW), col = i % SW_PER_ROW;
      const cx = 12 + cw * (col + 0.5), y = 44 + row * 112;
      if (y + sw + 30 > h) return;
      p.rects.push({ x: cx - sw / 2, y, w: sw, h: sw * 0.82, r: 10, fill: it.a, stroke: "#00000022", sw: 1 });
      p.texts.push({ x: cx, y: y + sw * 0.82 + 6, text: it.a.toUpperCase(), size: 10.5, color: INK, bold: true, font: "mono", align: "center" });
      if (it.b) p.texts.push({ x: cx, y: y + sw * 0.82 + 21, text: wrap(it.b, cw - 4, 10.5, m)[0] ?? "", size: 10.5, color: SOFT, align: "center" });
    });
  },
  fields: (_s, w) => [{ key: "title", x: 16, y: 12, w: w - 32, h: 22, size: 15, bold: true, color: INK, bg: "#FFFFFF", multiline: false }],
  form: [{ t: "text", key: "title", label: "Título" }, { t: "pairs", key: "items", label: "Cores", a: ["a", "Hex"], b: ["b", "Nome"], add: "+ Cor" }],
  text: (s) => `${s.title}\n${s.items.map((x) => `${x.a.toUpperCase()} ${x.b}`.trim()).join("\n")}`,
  toContent: (s) => ({ title: s.title, items: s.items.map((x) => ({ text: x.b || x.a, sub: x.a })) }),
  fromContent: (c, color) => ({ kind: "palette", title: c.title ?? "Paleta", color, items: (c.items ?? []).map((i) => ({ a: normHex(i.sub ?? "") ?? normHex(i.text) ?? "#cccccc", b: i.text })).slice(0, 30) }),
  resize: (prev, next, w, h) => (Math.ceil(prev.items.length / SW_PER_ROW) !== Math.ceil(next.items.length / SW_PER_ROW) ? { w, h: 56 + Math.max(1, Math.ceil(next.items.length / SW_PER_ROW)) * 112 } : { w, h }),
});

// ---------------- storyboard / quadrinhos ----------------
export const RATIOS = { "16:9": 9 / 16, "4:3": 3 / 4, "1:1": 1, "3:4": 4 / 3, "9:16": 16 / 9 } as const;
type Ratio = keyof typeof RATIOS;
const RATIO_KEYS = Object.keys(RATIOS) as Ratio[];
const FRAME_W = (r: Ratio) => (RATIOS[r] > 1.2 ? 130 : RATIOS[r] >= 1 ? 170 : 210);
const CAP_H = 40, PAD = 14, HEAD = 44;
const boardSize = (cols: number, rows: number, ratio: Ratio) => {
  const fw = FRAME_W(ratio), fh = Math.round(fw * RATIOS[ratio]);
  return { w: PAD + cols * (fw + PAD), h: HEAD + rows * (fh + CAP_H + 8) + 4 };
};
export const storyboard = defineBlock({
  kind: "storyboard", label: "Storyboard", hint: "Quadros numerados com legenda: desenhe dentro de cada quadro", behavior: "estruturado", palette: "block",
  make: () => ({ kind: "storyboard", title: "Storyboard", cols: 3, rows: 2, ratio: "16:9", captions: ["Plano geral", "Personagem entra", "Close", "", "", ""], color: BLOCK_COLORS[7] }),
  size: (s) => boardSize(s.cols, s.rows, s.ratio),
  clean: (r, color) => {
    const cols = Math.round(num(r.cols, 3, 1, 6)), rows = Math.round(num(r.rows, 2, 1, 6));
    const caps = strs(r.captions, 36, 200);
    return { kind: "storyboard", title: str(r.title, "", 120), cols, rows, ratio: oneOf(r.ratio, RATIO_KEYS, "16:9"), captions: Array.from({ length: cols * rows }, (_, i) => caps[i] ?? ""), color };
  },
  draw(s, w, h, m, p) {
    cardBg(p, w, h, 12, "#FFFFFF", 0.08);
    p.texts.push({ x: PAD, y: 14, text: s.title, size: 15, color: INK, bold: true });
    // quadros que cabem na caixa atual (o bloco pode ser esticado)
    const cellW = (w - PAD) / s.cols, fw = cellW - PAD, fh = Math.max(20, Math.min(fw * RATIOS[s.ratio], (h - HEAD - 4) / s.rows - CAP_H - 8));
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) {
      const i = r * s.cols + c, x = PAD + c * cellW, y = HEAD + r * (fh + CAP_H + 8);
      p.rects.push({ x, y, w: fw, h: fh, r: 4, fill: "#FFFFFF", stroke: INK, sw: 1.6 });
      p.rects.push({ x: x + 6, y: y + 6, w: 22, h: 18, r: 5, fill: s.color });
      p.texts.push({ x: x + 17, y: y + 8, text: String(i + 1), size: 11, color: onColor(s.color), bold: true, align: "center" });
      const cap = s.captions[i] ?? "";
      para(p, wrap(cap, fw, 11, m), x, y + fh + 6, 11, cap ? SOFT : MUTED, {}, 2);
      if (!cap) p.lines.push({ pts: [{ x, y: y + fh + 22 }, { x: x + fw, y: y + fh + 22 }], color: LINE, width: 1, dash: true });
    }
  },
  fields(s, w, h) {
    const cellW = (w - PAD) / s.cols, fw = cellW - PAD, fh = Math.max(20, Math.min(fw * RATIOS[s.ratio], (h - HEAD - 4) / s.rows - CAP_H - 8));
    const f: BField[] = [{ key: "title", x: PAD, y: 12, w: w - 2 * PAD, h: 22, size: 15, bold: true, color: INK, bg: "#FFFFFF", multiline: false }];
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) {
      const i = r * s.cols + c;
      f.push({ key: `captions.${i}`, x: PAD + c * cellW, y: HEAD + r * (fh + CAP_H + 8) + fh + 4, w: fw, h: 30, size: 11, color: SOFT, bg: "#FFFFFF", multiline: true, placeholder: "Legenda" });
    }
    return f;
  },
  form: [
    { t: "text", key: "title", label: "Título" },
    { t: "number", key: "cols", label: "Colunas", min: 1, max: 6 }, { t: "number", key: "rows", label: "Linhas", min: 1, max: 6 },
    { t: "select", key: "ratio", label: "Formato do quadro", options: [["16:9", "16:9 (vídeo)"], ["4:3", "4:3"], ["1:1", "Quadrado"], ["3:4", "3:4 (retrato)"], ["9:16", "9:16 (celular)"]] },
    { t: "lines", key: "captions", label: "Legendas", add: "+ Legenda" },
  ],
  text: (s) => `${s.title}\n${s.captions.map((c, i) => `${i + 1}. ${c}`).join("\n")}`,
  toContent: (s) => ({ title: s.title, items: s.captions.map((c) => ({ text: c })) }),
  fromContent: (c, color) => {
    const caps = contentItems(c).slice(0, 36), cols = Math.min(4, Math.max(1, caps.length || 3)), rows = Math.max(1, Math.ceil((caps.length || 3) / cols));
    return { kind: "storyboard", title: c.title ?? "Storyboard", cols, rows, ratio: "16:9", captions: Array.from({ length: cols * rows }, (_, i) => caps[i] ?? ""), color };
  },
  resize: (prev, next, w, h) => (prev.cols !== next.cols || prev.rows !== next.rows || prev.ratio !== next.ratio ? boardSize(next.cols, next.rows, next.ratio) : { w, h }),
});

export const EXTRA = [counter, countdown, mood, budget, poll, palette, storyboard];
