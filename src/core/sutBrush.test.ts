import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { SqliteFile, parseColumns, readTar } from "./sqlite";
import { effector, materialPaths, parseSut } from "./sutBrush";
import { dabsAlong, DEFAULT_TIP, cleanTip } from "./engine";
import { eraseToIntersection } from "./erase";
import { cleanAssets, registerAsset, withAssets } from "./assets";
import { createDoc, StrokeElement } from "./model";

const fixture = () => new Uint8Array(readFileSync(new URL("./__fixtures__/redondissimo.sut", import.meta.url)));

describe("pincéis do Clip Studio (0.20)", () => {
  it("lê o SQLite do .sut", () => {
    const db = new SqliteFile(fixture());
    expect([...db.tables().keys()]).toEqual(expect.arrayContaining(["Manager", "Node", "Variant"]));
    expect(db.rows("Node")[0].NodeName).toBe("Redondíssimo");
    const v = db.rows("Variant");
    expect(v).toHaveLength(2);
    expect(v[0]._PW_ID).toBe(1);
    expect(v[0].BrushSize).toBeCloseTo(12.75, 1);
    expect(parseColumns("CREATE TABLE t(_ID INTEGER PRIMARY KEY AUTOINCREMENT, a TEXT, b BLOB)")).toEqual({ columns: ["_ID", "a", "b"], rowidCol: "_ID" });
  });
  it("converte para pincel de carimbos", () => {
    const r = parseSut(fixture());
    expect(r.brush.label).toBe("Redondíssimo");
    expect(r.brush.render).toBe("dab");
    expect(r.brush.tip?.spacing).toBeCloseTo(0.039, 3);
    expect(r.brush.tip?.flow).toBeCloseTo(0.42, 2);
    expect(r.brush.thinning).toBeGreaterThan(0); // tamanho pela pressão
    expect(r.brush.minSize).toBeCloseTo(0.8, 2);
    expect(r.tip).toBeUndefined();
    expect(() => parseSut(new Uint8Array(100))).toThrow();
  });
  it("lê tar e caminhos de material em UTF-16", () => {
    const enc = new TextEncoder();
    const header = new Uint8Array(512);
    header.set(enc.encode("thumbnail/thumbnail.png"), 0);
    header.set(enc.encode("00000000003\0"), 124);
    header[156] = 48;
    const tar = new Uint8Array(1024 + 512);
    tar.set(header, 0);
    tar.set([1, 2, 3], 512);
    expect([...readTar(tar).get("thumbnail/thumbnail.png")!]).toEqual([1, 2, 3]);
    const path = ".:13:90:abc:data:material_0.layer";
    const blob = new Uint8Array(6 + path.length * 2);
    for (let i = 0; i < path.length; i++) blob[6 + 2 * i] = path.charCodeAt(i);
    expect(materialPaths(blob)).toEqual([path]);
    const fx = new Uint8Array(44);
    new DataView(fx.buffer).setUint32(8, 0x10);
    new DataView(fx.buffer).setUint32(12, 40);
    expect(effector(fx)).toEqual({ pressure: true, random: false, min: 0.4 });
  });
  it("spray, giro aleatório e variação de cor nos carimbos (mesma semente = mesmo desenho)", () => {
    const samples = [{ x: 0, y: 0, r: 10, a: 1 }, { x: 100, y: 0, r: 10, a: 1 }];
    const tip = cleanTip({ spacing: 0.5, scatter: 2, count: 3, rotRandom: 1, hueJ: 0.2 });
    const a = dabsAlong(samples, tip, 7), b = dabsAlong(samples, tip, 7);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(30);
    expect(a.some((d) => Math.abs(d.y) > 5)).toBe(true);
    expect(a.every((d) => Math.hypot(d.y, 0) <= 20.001)).toBe(true);
    expect(a.every((d) => d.dh !== undefined && Math.abs(d.dh) <= 0.2)).toBe(true);
    expect(dabsAlong(samples, DEFAULT_TIP, 1).every((d) => d.dh === undefined)).toBe(true);
    expect(cleanTip({ image: "csp:x-tip" }).image).toBe("csp:x-tip");
    expect(cleanTip({ image: "javascript:alert(1)" }).image).toBeUndefined();
  });
});

describe("borracha (0.20)", () => {
  const st = (id: string, pts: [number, number][]): StrokeElement => ({ id, type: "stroke", points: pts.map(([x, y]) => ({ x, y, p: 0.5 })), color: "#000", width: 2, sens: 0, taper: 0, brush: "pen", opacity: 1 });
  it("apaga até a interseção", () => {
    const h = st("h", [[0, 0], [100, 0]]);
    const v1 = st("v1", [[30, -10], [30, 10]]), v2 = st("v2", [[70, -10], [70, 10]]);
    const res = eraseToIntersection(h, 50, 0, 3, [h, v1, v2])!;
    expect(res).toHaveLength(2);
    expect(res[0].points.at(-1)!.x).toBeCloseTo(30);
    expect(res[1].points[0].x).toBeCloseTo(70);
    expect(res[1].id).not.toBe(h.id);
    // sem cruzamentos: some inteiro
    expect(eraseToIntersection(h, 50, 0, 3, [h])).toEqual([]);
    // longe: não toca
    expect(eraseToIntersection(h, 50, 40, 3, [h])).toBeNull();
    // perto da ponta: só o pedaço até o primeiro cruzamento sai
    const end = eraseToIntersection(h, 10, 0, 3, [h, v1, v2])!;
    expect(end).toHaveLength(1);
    expect(end[0].points[0].x).toBeCloseTo(30);
  });
});

describe("recursos do documento (0.20)", () => {
  it("embute só o que os traços usam e limpa lixo", () => {
    registerAsset("csp:t1", "data:image/png;base64,AAAA");
    const doc = createDoc();
    const s: StrokeElement = { id: "s", type: "stroke", points: [], color: "#000", width: 2, sens: 0, taper: 0, brush: "pen", opacity: 1, dyn: { thinning: 0, simThinning: 0, minSize: 1, smoothing: 0, round: true, taperStart: 0, gamma: 1, blend: "normal", tip: { ...DEFAULT_TIP, image: "csp:t1" } } };
    const next = { ...doc, pages: [{ ...doc.pages[0], elements: [s] }] };
    expect(withAssets(next, doc).assets).toEqual({ "csp:t1": "data:image/png;base64,AAAA" });
    expect(withAssets(doc, doc)).toBe(doc);
    expect(cleanAssets({ "csp:a": "data:image/png;base64,QQ==", bad: "x", "csp:b": "javascript:1" })).toEqual({ "csp:a": "data:image/png;base64,QQ==" });
  });
});
