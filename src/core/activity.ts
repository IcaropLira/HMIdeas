// Atividade da Home (0.33), parte pura: dias em que o app foi usado (contagem de edições por dia) e os últimos
// acontecimentos (criou, importou, revisou…). Fica no localStorage; nada disso entra no documento.

export type ActivityKind = "created" | "imported" | "edited" | "studied" | "attached" | "deleted";
export interface ActivityEvent { t: number; kind: ActivityKind; label: string }
export interface ActivityLog { days: Record<string, number>; events: ActivityEvent[] }

export const MAX_EVENTS = 30;
export const MAX_DAYS = 400;
const KINDS: ActivityKind[] = ["created", "imported", "edited", "studied", "attached", "deleted"];

/** "AAAA-MM-DD" no fuso local. */
export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const emptyLog = (): ActivityLog => ({ days: {}, events: [] });

/** Aceita qualquer coisa (JSON velho/corrompido) e devolve um registro válido. */
export function cleanActivity(raw: unknown): ActivityLog {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ActivityLog>;
  const days: Record<string, number> = {};
  if (r.days && typeof r.days === "object") {
    for (const [k, v] of Object.entries(r.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(v) && (v as number) > 0) days[k] = Math.min(1e6, Math.round(v as number));
  }
  const events = Array.isArray(r.events)
    ? r.events.filter((e): e is ActivityEvent => !!e && Number.isFinite(e.t) && KINDS.includes(e.kind) && typeof e.label === "string")
      .map((e) => ({ t: e.t, kind: e.kind, label: e.label.slice(0, 120) })).slice(0, MAX_EVENTS)
    : [];
  return trimDays({ days, events });
}

function trimDays(log: ActivityLog): ActivityLog {
  const keys = Object.keys(log.days);
  if (keys.length <= MAX_DAYS) return log;
  const keep = keys.sort().slice(-MAX_DAYS);
  return { ...log, days: Object.fromEntries(keep.map((k) => [k, log.days[k]])) };
}

/** Soma `n` ao dia de `now`. */
export function bumpDay(log: ActivityLog, now: number, n = 1): ActivityLog {
  const k = dayKey(now);
  return trimDays({ ...log, days: { ...log.days, [k]: (log.days[k] ?? 0) + n } });
}

/** Novo acontecimento no topo. "Editou X" seguido não se repete: só atualiza a hora. */
export function addEvent(log: ActivityLog, ev: ActivityEvent): ActivityLog {
  const first = log.events[0];
  const events = first && first.kind === ev.kind && first.label === ev.label && ev.kind === "edited"
    ? [ev, ...log.events.slice(1)]
    : [ev, ...log.events].sort((a, b) => b.t - a.t).slice(0, MAX_EVENTS);
  return bumpDay({ ...log, events }, ev.t);
}

/** Quantos dias tiveram alguma atividade. */
export const activeDays = (log: ActivityLog) => Object.keys(log.days).length;

/** Contagem dos últimos `n` dias (o mais antigo primeiro, hoje por último). */
export function lastDays(log: ActivityLog, now: number, n: number): { day: string; count: number }[] {
  const out: { day: string; count: number }[] = [];
  const d = new Date(now);
  for (let i = n - 1; i >= 0; i--) {
    const k = dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i).getTime());
    out.push({ day: k, count: log.days[k] ?? 0 });
  }
  return out;
}

/** Dias seguidos até hoje (ou até ontem, se hoje ainda não teve nada). */
export function streak(log: ActivityLog, now: number): number {
  const d = new Date(now);
  let i = log.days[dayKey(now)] ? 0 : 1, n = 0;
  while (log.days[dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i).getTime())]) { n++; i++; }
  return n;
}

/** "há 2 h", "ontem"… para a lista de atividade. */
export function shortAgo(t: number, now: number): string {
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86400);
  if (d < 7) return d === 1 ? "ontem" : `há ${d} d`;
  return new Date(t).toLocaleDateString();
}

export function eventText(e: ActivityEvent): string {
  switch (e.kind) {
    case "created": return `Criou “${e.label}”`;
    case "imported": return `Importou “${e.label}”`;
    case "studied": return `Revisou fichas em “${e.label}”`;
    case "attached": return `Anexou em “${e.label}”`;
    case "deleted": return `Excluiu “${e.label}”`;
    default: return `Editou “${e.label}”`;
  }
}
