// Ponte sem Pixi entre o renderer ativo e os painéis (miniaturas fiéis, 0.30): importar daqui não carrega o Pixi.
export interface Snapshot { url: string; x: number; y: number; w: number; h: number }
export interface SnapshotSource {
  snapshot(b: { x: number; y: number; w: number; h: number }, max: number, layerId?: string, fixed?: boolean): Snapshot | null;
  diagnostics?(): RenderInfo;
}
export interface RenderInfo { webgl: string; gpu: string; width: number; height: number; resolution: number; antialias: boolean; freeze: string }

let current: SnapshotSource | null = null;
const listeners = new Set<() => void>();

export const activeRenderer = () => current;
export function setActiveRenderer(r: SnapshotSource | null, only?: SnapshotSource) {
  if (r || current === only) current = r;
}
/** Avisa quando o quadro mudou (as miniaturas refazem a foto). */
export function onSceneChange(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }
export function sceneChanged() { for (const f of listeners) f(); }
