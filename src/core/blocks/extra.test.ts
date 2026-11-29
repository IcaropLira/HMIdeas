import { describe, expect, it } from "vitest";
import { blockHitAt, blockPrims, blockTap, cleanBlock, defaultBlock, defaultBlockSize } from "./index";
import { daysUntil, fmtMoney, normHex, parseDay, parseMoney } from "./defs/extra";
import { BlockKind, BlockSpec } from "./types";

const tap = (s: BlockSpec, action: string, pick = 0) => {
  const { w, h } = defaultBlockSize(s), p = blockPrims(s, w, h);
  const hit = p.hits.filter((x) => x.action === action)[pick];
  expect(hit, `${s.kind}/${action}`).toBeTruthy();
  expect(blockHitAt(p, hit.x + hit.w / 2, hit.y + hit.h / 2)?.action).toBe(action);
  return blockTap(s, hit);
};
const as = <K extends BlockKind>(s: BlockSpec, _k: K) => s as Extract<BlockSpec, { kind: K }>;

describe("blocos novos (0.30)", () => {
  it("contador sobe e desce pelo passo, sem ficar negativo", () => {
    let s = defaultBlock("counter");
    s = tap(tap(s, "inc"), "inc");
    expect(as(s, "counter").value).toBe(2);
    s = tap(tap(tap(s, "dec"), "dec"), "dec");
    expect(as(s, "counter").value).toBe(0);
    const half = { ...as(defaultBlock("counter"), "counter"), step: 0.5 };
    expect(as(tap(half, "inc"), "counter").value).toBe(0.5);
  });

  it("contagem regressiva lê as duas formas de data e conta os dias", () => {
    expect(parseDay("2026-12-25")).toBe(Date.UTC(2026, 11, 25));
    expect(parseDay("25/12/2026")).toBe(Date.UTC(2026, 11, 25));
    expect(parseDay("31/02/2026")).toBeNull();
    expect(parseDay("amanhã")).toBeNull();
    expect(daysUntil("2026-12-25", Date.UTC(2026, 11, 20))).toBe(5);
    expect(daysUntil("2026-12-15", Date.UTC(2026, 11, 20))).toBe(-5);
    const s = as(defaultBlock("countdown"), "countdown");
    expect(daysUntil(s.date)).toBe(30);
  });

  it("humor: tocar no dia passa pelos cinco rostos e volta ao vazio", () => {
    let s = defaultBlock("mood");
    const day = 3;
    expect(as(s, "mood").moods[day]).toBe(-1);
    for (let i = 0; i < 5; i++) s = tap(s, "mood", day);
    expect(as(s, "mood").moods[day]).toBe(4);
    s = tap(s, "mood", day);
    expect(as(s, "mood").moods[day]).toBe(-1);
    // saneamento alinha os humores com os dias
    const c = cleanBlock({ kind: "mood", days: ["A", "B"], moods: [9, "x", 2] });
    expect(c && as(c, "mood").moods).toEqual([4, -1]);
  });

  it("orçamento entende valores em real e soma o saldo", () => {
    expect(parseMoney("1.200,50")).toBe(1200.5);
    expect(parseMoney("-45,9")).toBe(-45.9);
    expect(parseMoney("R$ 30")).toBe(30);
    expect(parseMoney("12.5")).toBe(12.5);
    expect(parseMoney("abc")).toBe(0);
    expect(fmtMoney(1234567.891)).toBe("1.234.567,89");
    expect(fmtMoney(-5)).toBe("−5,00");
    const s = defaultBlock("budget"), { w, h } = defaultBlockSize(s);
    expect(blockPrims(s, w, h).texts.some((t) => t.text === "R$ 970,00")).toBe(true);
  });

  it("votação conta votos, mostra a porcentagem e zera", () => {
    let s = tap(defaultBlock("poll"), "vote", 1);
    s = tap(tap(s, "vote", 1), "vote", 0);
    expect(as(s, "poll").votes).toEqual([1, 2, 0]);
    const { w, h } = defaultBlockSize(s);
    expect(blockPrims(s, w, h).texts.some((t) => t.text === "67% · 2")).toBe(true);
    expect(as(tap(s, "reset"), "poll").votes).toEqual([0, 0, 0]);
  });

  it("paleta normaliza os códigos e storyboard tem uma legenda por quadro", () => {
    expect(normHex("#ABC")).toBe("#aabbcc");
    expect(normHex("2a9d8f")).toBe("#2a9d8f");
    expect(normHex("azul")).toBeNull();
    const p = cleanBlock({ kind: "palette", title: "x", items: [{ a: "F00", b: "Vermelho" }, { a: "?", b: "" }] });
    expect(p && as(p, "palette").items.map((i) => i.a)).toEqual(["#ff0000", "#cccccc"]);
    const sb = cleanBlock({ kind: "storyboard", cols: 3, rows: 2, ratio: "21:9", captions: ["a"] });
    expect(sb && as(sb, "storyboard").captions).toEqual(["a", "", "", "", "", ""]);
    expect(sb && as(sb, "storyboard").ratio).toBe("16:9");
    const big = cleanBlock({ kind: "storyboard", cols: 99, rows: -3 });
    expect(big && [as(big, "storyboard").cols, as(big, "storyboard").rows]).toEqual([6, 1]);
  });
});
