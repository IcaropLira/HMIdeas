import { describe, expect, it } from "vitest";
import { addFolder, dropLayerOn, effectiveLayers, groupFolders, layerRows, moveFolder, patchFolder, removeFolder, setFolder } from "./layerFolders";
import { clipUnits } from "./layerPro";
import { createPage, makeLayer, normalizeDoc, createDoc, type Layer, type Page } from "./model";
import { interactiveElements } from "./layers";

const L = (id: string, extra: Partial<Layer> = {}): Layer => ({ ...makeLayer(id), id, name: id, ...extra });
const pg = (layers: Layer[]): Page => ({ ...createPage(), layers });
const ids = (p: Page) => p.layers.map((l) => l.id).join(",");

describe("pastas de camadas (0.24)", () => {
  it("criar pasta, entrar e sair mantém as camadas da pasta juntas", () => {
    let p = pg([L("a"), L("b"), L("c"), L("d")]);
    const r = addFolder(p, ["b"]);
    p = r.page;
    expect(p.layerFolders).toHaveLength(1);
    p = setFolder(p, "d", r.id); // d (topo) entra: fica no topo da pasta, logo acima de b
    expect(ids(p)).toBe("a,b,d,c");
    p = setFolder(p, "b", null);
    expect(p.layers.find((l) => l.id === "b")!.folder).toBeUndefined();
    p = setFolder(p, "d", null); // pasta vazia some
    expect(p.layerFolders).toBeUndefined();
  });

  it("groupFolders junta membros espalhados ao lado do mais alto", () => {
    const out = groupFolders([L("a", { folder: "f" }), L("b"), L("c", { folder: "f" })]);
    expect(out.map((l) => l.id).join(",")).toBe("b,a,c");
  });

  it("pasta oculta/travada/opaca vale para as camadas e para a interação", () => {
    let p = pg([L("a"), L("b")]);
    const r = addFolder(p, ["a"]);
    p = patchFolder(r.page, r.id, { visible: false, opacity: 0.5 });
    const eff = effectiveLayers(p);
    expect(eff.find((l) => l.id === "a")).toMatchObject({ visible: false, opacity: 0.5 });
    expect(eff.find((l) => l.id === "b")!.visible).toBe(true);
    const el = { id: "s", type: "stroke", points: [{ x: 0, y: 0, p: 0.5 }], color: "#000", width: 2, layerId: "a" } as never;
    expect(interactiveElements({ ...p, elements: [el] })).toHaveLength(0);
  });

  it("linhas da lista: cabeçalho antes das camadas; pasta fechada esconde", () => {
    let p = pg([L("a"), L("b"), L("c")]);
    const r = addFolder(p, ["a", "b"]);
    p = r.page;
    expect(layerRows(p).map((x) => (x.kind === "folder" ? "F" : x.layer.id)).join(",")).toBe("c,F,b,a");
    p = patchFolder(p, r.id, { open: false });
    expect(layerRows(p).map((x) => (x.kind === "folder" ? "F" : x.layer.id)).join(",")).toBe("c,F");
  });

  it("mover a pasta inteira, soltar camada sobre outra, desfazer pasta", () => {
    let p = pg([L("a"), L("b"), L("c")]);
    const r = addFolder(p, ["a"]);
    p = moveFolder(r.page, r.id, 1);
    expect(ids(p)).toBe("b,a,c");
    p = dropLayerOn(p, "c", "a"); // c entra na pasta de a
    expect(p.layers.find((l) => l.id === "c")!.folder).toBe(r.id);
    expect(removeFolder(p, r.id).layerFolders).toBeUndefined();
    const gone = removeFolder(p, r.id, true);
    expect(ids(gone)).toBe("b");
  });

  it("máscara se prende à base como as recortadas; o arquivo guarda tudo", () => {
    const layers = [L("base"), L("m", { mask: true }), L("top")];
    expect(clipUnits(layers).map((u) => [u.base.id, u.clipped.map((c) => c.id)])).toEqual([["base", ["m"]], ["top", []]]);
    const d = createDoc();
    const page = { ...d.pages[0], layers: [L("x", { folder: "f", alphaLock: true, reference: true }), L("y", { folder: "nada" })], layerFolders: [{ id: "f", name: "P", visible: true, locked: false, opacity: 2, open: true }] };
    const n = normalizeDoc({ ...d, pages: [page] }).pages[0];
    expect(n.layerFolders).toEqual([{ id: "f", name: "P", visible: true, locked: false, opacity: 1, open: true }]);
    expect(n.layers[0]).toMatchObject({ folder: "f", alphaLock: true, reference: true });
    expect(n.layers[1].folder).toBeUndefined();
  });
});
