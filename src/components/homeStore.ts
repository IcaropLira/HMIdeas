// Estado da Home que não é documento (0.33): nome da pessoa (saudação), registro de atividade e a seção aberta no menu.
import { create } from "zustand";
import { ActivityEvent, ActivityLog, addEvent, bumpDay, cleanActivity, emptyLog } from "../core/activity";

const NAME_KEY = "hm-ideas:user-name", ACT_KEY = "hm-ideas:activity-v1", VIEW_KEY = "hm-ideas:home-view";
export type HomeView = "inicio" | "cadernos" | "fichas" | "boards" | "anexos";
const VIEWS: HomeView[] = ["inicio", "cadernos", "fichas", "boards", "anexos"];

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const loadLog = (): ActivityLog => { try { return cleanActivity(JSON.parse(read(ACT_KEY) || "null")); } catch { return emptyLog(); } };

interface HomeState {
  name: string;
  setName: (name: string) => void;
  log: ActivityLog;
  record: (ev: Omit<ActivityEvent, "t">) => void;
  /** Conta uma edição no dia de hoje (sem criar linha na lista). */
  touch: () => void;
  view: HomeView;
  setView: (v: HomeView) => void;
}

export const useHome = create<HomeState>((set, get) => ({
  name: typeof localStorage === "undefined" ? "" : (read(NAME_KEY) ?? "").slice(0, 40),
  setName: (raw) => { const name = raw.replace(/\s+/g, " ").trim().slice(0, 40); set({ name }); write(NAME_KEY, name); },
  log: typeof localStorage === "undefined" ? emptyLog() : loadLog(),
  record: (ev) => { const log = addEvent(get().log, { ...ev, t: Date.now() }); set({ log }); write(ACT_KEY, JSON.stringify(log)); },
  touch: () => { const log = bumpDay(get().log, Date.now()); set({ log }); write(ACT_KEY, JSON.stringify(log)); },
  view: (() => { const v = typeof localStorage === "undefined" ? null : read(VIEW_KEY); return VIEWS.includes(v as HomeView) ? (v as HomeView) : "inicio"; })(),
  setView: (view) => { set({ view }); write(VIEW_KEY, view); },
}));

/** "Bom dia", "Boa tarde" ou "Boa noite" pela hora local. */
export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}
