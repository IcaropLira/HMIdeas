import { describe, expect, it } from "vitest";
import { DEFAULT_PERF, cleanPerf, renderResolution, withMode, withPatch } from "./perf";

describe("desempenho", () => {
  it("limpa lixo e mantém o padrão", () => {
    expect(cleanPerf(null)).toEqual(DEFAULT_PERF);
    expect(cleanPerf({ resolution: 3, fpsCap: 45, mode: "turbo", effects: "sim" })).toEqual(DEFAULT_PERF);
    expect(cleanPerf({ resolution: 1.5, fpsCap: 30 }).resolution).toBe(1.5);
  });
  it("modos prontos e personalizado", () => {
    const max = withMode(DEFAULT_PERF, "max");
    expect([max.mode, max.resolution, max.effects, max.antialias]).toEqual(["max", 1, false, false]);
    const custom = withPatch(max, { effects: true });
    expect(custom.mode).toBe("custom");
    expect(withPatch(custom, { effects: false }).mode).toBe("max"); // voltou a bater com um modo pronto
    expect(withMode({ ...DEFAULT_PERF, showFps: true }, "battery").showFps).toBe(true); // medidor não muda com o modo
  });
  it("resolução efetiva", () => {
    expect(renderResolution("native", 3)).toBe(3);
    expect(renderResolution(2, 3)).toBe(2);
    expect(renderResolution(1.5, 1)).toBe(1);
    expect(renderResolution(1, NaN)).toBe(1);
  });
});
