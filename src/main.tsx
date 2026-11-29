import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { initBrushAssets, initCustomBrushes } from "./core/brushPresets";
import { initCspBrushes } from "./components/cspBrushes";
import { initTheme } from "./core/theme";
import "./styles.css";
import "./fonts";

// StrictMode desligado de propósito: o Pixi inicializa de forma assíncrona num <canvas>,
// e o duplo mount do modo de desenvolvimento quebraria o contexto WebGL.
// Pincéis do usuário precisam estar registrados ANTES do primeiro traço/painel (senão o brush salvo cai na caneta).
initCspBrushes();
initBrushAssets();
initCustomBrushes();
initTheme();

createRoot(document.getElementById("root")!).render(<ErrorBoundary><App /></ErrorBoundary>);
