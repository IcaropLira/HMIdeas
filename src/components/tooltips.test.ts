import { describe, expect, it } from "vitest";
import { splitShortcut } from "./Tooltips";

describe("dicas", () => {
  it("separa o atalho do fim do texto", () => {
    expect(splitShortcut("Desfazer (Ctrl+Z)")).toEqual({ label: "Desfazer", kbd: "Ctrl+Z" });
    expect(splitShortcut("Caneta (P)")).toEqual({ label: "Caneta", kbd: "P" });
    expect(splitShortcut("Ajuda (F1)")).toEqual({ label: "Ajuda", kbd: "F1" });
  });
  it("parênteses que não são atalho ficam no texto", () => {
    expect(splitShortcut("Opções (selecione algo)")).toEqual({ label: "Opções (selecione algo)", kbd: "" });
    expect(splitShortcut("Sem atalho")).toEqual({ label: "Sem atalho", kbd: "" });
  });
});
