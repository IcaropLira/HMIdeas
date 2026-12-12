import { describe, expect, it } from "vitest";
import { activeDays, addEvent, bumpDay, cleanActivity, dayKey, emptyLog, eventText, lastDays, MAX_EVENTS, streak } from "./activity";
import { attachmentsOf, cardsOf, dueOf, isBoard } from "./homeStats";
import { createDoc } from "./model";
import { makeBlockElement } from "./blockElement";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 12, 15).getTime();

describe("atividade da Home", () => {
  it("conta dias e eventos", () => {
    let log = emptyLog();
    log = addEvent(log, { t: NOW, kind: "created", label: "Física" });
    log = addEvent(log, { t: NOW - DAY, kind: "edited", label: "Física" });
    expect(activeDays(log)).toBe(2);
    expect(log.events[0].label).toBe("Física");
    expect(lastDays(log, NOW, 3).map((d) => d.count)).toEqual([0, 1, 1]);
    expect(streak(log, NOW)).toBe(2);
    expect(eventText(log.events[0])).toContain("Criou");
  });
  it("edição repetida do mesmo caderno não enche a lista", () => {
    let log = emptyLog();
    for (let i = 0; i < 5; i++) log = addEvent(log, { t: NOW + i, kind: "edited", label: "A" });
    expect(log.events).toHaveLength(1);
    expect(log.events[0].t).toBe(NOW + 4);
    for (let i = 0; i < 50; i++) log = addEvent(log, { t: NOW + i, kind: "created", label: `C${i}` });
    expect(log.events).toHaveLength(MAX_EVENTS);
  });
  it("sequência começa ontem se hoje não teve nada", () => {
    const log = bumpDay(bumpDay(emptyLog(), NOW - DAY), NOW - 2 * DAY);
    expect(streak(log, NOW)).toBe(2);
  });
  it("limpa lixo", () => {
    const log = cleanActivity({ days: { "2026-12-01": 3, bad: 2, "2026-12-02": -1 }, events: [{ t: 1, kind: "created", label: "x" }, { t: "x" }, null] });
    expect(log.days).toEqual({ "2026-12-01": 3 });
    expect(log.events).toHaveLength(1);
    expect(cleanActivity("lixo")).toEqual(emptyLog());
    expect(dayKey(NOW)).toBe("2026-12-12");
  });
});

describe("estatísticas dos cadernos", () => {
  it("fichas, boards e anexos", () => {
    const doc = createDoc();
    expect(isBoard(doc)).toBe(true);
    const card = makeBlockElement({ kind: "flashcard", front: "2+2", back: "4", flipped: false, color: "#fff" }, { x: 0, y: 0 });
    const img = { ...makeBlockElement({ kind: "flashcard", front: "", back: "", flipped: false, color: "#fff" }, { x: 0, y: 0 }), kind: "image" as const, block: undefined, title: "foto.png", data: "data:image/png;base64,AA" };
    const fill = { ...img, id: "f", title: "Preenchimento" };
    doc.pages[0] = { ...doc.pages[0], elements: [card, img, fill] };
    const cards = cardsOf(doc);
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toBe("2+2");
    expect(dueOf(cards, NOW)).toBe(1);
    const at = attachmentsOf(doc);
    expect(at).toHaveLength(1);
    expect(at[0].src).toContain("data:image");
    doc.pages[0] = { ...doc.pages[0], size: { w: 794, h: 1123, name: "A4" } };
    expect(isBoard(doc)).toBe(false);
  });
});
