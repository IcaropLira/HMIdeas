import { beforeEach, describe, expect, it } from "vitest";
import { activeBrushId, pickBrush, useTool } from "./store";

describe("biblioteca de pincéis compartilhada (caneta e borracha)", () => {
  beforeEach(() => useTool.getState().set({ tool: "pen", brush: "pen", eraserBrush: "paint", eraserMode: "stroke" }));

  it("com a caneta, escolhe o pincel da caneta", () => {
    pickBrush("ink");
    const t = useTool.getState();
    expect(t.brush).toBe("ink");
    expect(t.eraserBrush).toBe("paint");
    expect(activeBrushId(t)).toBe("ink");
  });

  it("com a borracha, o pincel vira a ponta dela e liga o modo Pincel", () => {
    useTool.getState().setTool("eraser");
    pickBrush("pencil");
    const t = useTool.getState();
    expect(t.tool).toBe("eraser");
    expect(t.eraserBrush).toBe("pencil");
    expect(t.eraserMode).toBe("brush");
    expect(t.brush).toBe("pen"); // a caneta continua com o dela
    expect(activeBrushId(t)).toBe("pencil");
  });

  it("de outra ferramenta, escolher um pincel volta para a caneta", () => {
    useTool.getState().setTool("select");
    pickBrush("marker");
    expect(useTool.getState().tool).toBe("pen");
    expect(useTool.getState().brush).toBe("marker");
  });

  it("id desconhecido cai num pincel válido", () => {
    useTool.getState().setTool("eraser");
    pickBrush("nao-existe");
    expect(useTool.getState().eraserBrush).toBe("pen");
  });
});

describe("desfocar e esfumar", () => {
  it("com a ferramenta Desfocar/Esfumar, o pincel escolhido vira o dela", () => {
    useTool.getState().set({ tool: "blur", brush: "pen", blurBrush: "airbrush" });
    pickBrush("csp-nao-existe-mas-cai-na-caneta");
    expect(useTool.getState().blurBrush).toBe("pen");
    pickBrush("pencil");
    const t = useTool.getState();
    expect(t.tool).toBe("blur");
    expect(t.blurBrush).toBe("pencil");
    expect(t.brush).toBe("pen");
    expect(activeBrushId(t)).toBe("pencil");
  });
});
