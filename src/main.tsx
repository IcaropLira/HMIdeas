import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { initBrushAssets, initCustomBrushes } from "./core/brushPresets";
import { initCspBrushes } from "./components/cspBrushes";
import { initBrushPack } from "./core/brushPack";
import { useBrushLib } from "./core/brushLibrary";
import { listBrushes } from "./core/brushes";
import { initTheme, useTheme } from "./core/theme";
import { applyUiScale } from "./components/uiScale";
import "./styles.css";
import "./fonts";

// StrictMode desligado de propósito: o Pixi inicializa de forma assíncrona num <canvas>,
// e o duplo mount do modo de desenvolvimento quebraria o contexto WebGL.
// Pincéis do usuário precisam estar registrados ANTES do primeiro traço/painel (senão o brush salvo cai na caneta).
initCspBrushes();
initBrushPack(); // 0.32: pack de pincéis de pintura (5 pastas)
initBrushAssets();
initCustomBrushes();
useBrushLib.getState().sync(listBrushes()); // 0.30: pastas da biblioteca de pincéis
initTheme();
// 0.30: escala da interface (zoom do webview no computador; zoom do CSS com coordenadas corrigidas no navegador/Android)
applyUiScale(useTheme.getState().uiScale);
useTheme.subscribe((s, prev) => { if (s.uiScale !== prev.uiScale) applyUiScale(s.uiScale); });

createRoot(document.getElementById("root")!).render(<ErrorBoundary><App /></ErrorBoundary>);
