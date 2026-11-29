import { describe, expect, it } from "vitest";
import {
  addFolder, cleanLibrary, defaultLibrary, folderOf, moveBrush, moveFolder, placeAfter, reconcile, removeFolder, renameFolder, setActiveFolder, toggleFolder,
} from "./brushLibrary";

const NATIVE = ["pen", "writer", "pencil", "marker", "paint", "airbrush"].map((id) => ({ id }));
const ids = (lib: ReturnType<typeof defaultLibrary>) => lib.folders.map((f) => f.id);

describe("biblioteca de pincéis (pastas)", () => {
  it("começa com as pastas do app e cada pincel numa pasta só", () => {
    const lib = defaultLibrary(NATIVE);
    expect(ids(lib)).toEqual(["canetas", "lapis", "marcadores", "pinceis", "texturas", "aerografo"]);
    expect(folderOf(lib, "pencil")?.id).toBe("lapis");
    expect(folderOf(lib, "airbrush")?.id).toBe("aerografo");
    // pincéis que não existem saem da pasta
    expect(lib.folders.find((f) => f.id === "canetas")?.brushes).toEqual(["pen", "writer"]);
    const all = lib.folders.flatMap((f) => f.brushes);
    expect(new Set(all).size).toBe(all.length);
  });

  it("pincel novo vai para a pasta do grupo dele (criada se preciso) ou para Pincéis", () => {
    let lib = defaultLibrary(NATIVE);
    lib = reconcile(lib, [...NATIVE, { id: "u1", group: "Meus" }, { id: "u2", group: "meus" }, { id: "s1", group: "Importados (.sut)" }, { id: "x" }]);
    expect(folderOf(lib, "u1")?.name).toBe("Meus");
    expect(folderOf(lib, "u2")?.id).toBe(folderOf(lib, "u1")?.id);
    expect(folderOf(lib, "s1")?.name).toBe("Importados");
    expect(folderOf(lib, "s1")?.icon).toBe("import");
    expect(folderOf(lib, "x")?.id).toBe("pinceis");
    // apagar o pincel o tira da pasta, a pasta continua
    lib = reconcile(lib, NATIVE);
    expect(folderOf(lib, "u1")).toBeNull();
    expect(lib.folders.some((f) => f.name === "Meus")).toBe(true);
  });

  it("cria, renomeia, abre/fecha, escolhe e reordena pastas", () => {
    let lib = defaultLibrary(NATIVE);
    const r = addFolder(lib, "Favoritos", "star", 0);
    lib = r.lib;
    expect(lib.folders[0]).toMatchObject({ id: "favoritos", name: "Favoritos", icon: "star", brushes: [] });
    expect(addFolder(lib, "Favoritos").id).toBe("favoritos-2");
    lib = renameFolder(lib, r.id, "  Preferidos  ");
    expect(lib.folders[0].name).toBe("Preferidos");
    expect(renameFolder(lib, r.id, "   ")).toBe(lib);
    lib = toggleFolder(lib, r.id);
    expect(lib.folders[0].open).toBe(false);
    lib = setActiveFolder(lib, r.id);
    expect(lib.active).toBe(r.id);
    expect(setActiveFolder(lib, "nada").active).toBe(r.id);
    lib = moveFolder(lib, r.id, 3);
    expect(ids(lib).indexOf(r.id)).toBe(2);
  });

  it("move pincéis entre pastas e dentro da mesma pasta", () => {
    let lib = defaultLibrary(NATIVE);
    lib = moveBrush(lib, "pencil", "canetas", 0);
    expect(lib.folders.find((f) => f.id === "canetas")?.brushes).toEqual(["pencil", "pen", "writer"]);
    expect(lib.folders.find((f) => f.id === "lapis")?.brushes).toEqual([]);
    lib = moveBrush(lib, "pencil", "canetas", 3); // para o fim da mesma pasta
    expect(lib.folders.find((f) => f.id === "canetas")?.brushes).toEqual(["pen", "writer", "pencil"]);
    expect(moveBrush(lib, "pen", "nada")).toBe(lib);
    lib = placeAfter(reconcile(lib, [...NATIVE, { id: "pen-copia" }]), "pen-copia", "pen");
    expect(lib.folders.find((f) => f.id === "canetas")?.brushes).toEqual(["pen", "pen-copia", "writer", "pencil"]);
  });

  it("apagar uma pasta leva os pincéis para outra; a última pasta não sai", () => {
    let lib = defaultLibrary(NATIVE);
    lib = setActiveFolder(lib, "lapis");
    lib = removeFolder(lib, "lapis");
    expect(ids(lib)).not.toContain("lapis");
    expect(folderOf(lib, "pencil")?.id).toBe("canetas");
    expect(lib.active).toBe("canetas");
    lib = removeFolder(lib, "marcadores", "aerografo");
    expect(folderOf(lib, "marker")?.id).toBe("aerografo");
    let one = lib;
    while (one.folders.length > 1) one = removeFolder(one, one.folders[0].id);
    expect(removeFolder(one, one.folders[0].id)).toBe(one);
    expect(one.folders[0].brushes.sort()).toEqual(NATIVE.map((b) => b.id).sort());
  });

  it("saneia o que vem do armazenamento", () => {
    expect(cleanLibrary(null)).toBeNull();
    expect(cleanLibrary({ folders: "x" })).toBeNull();
    expect(cleanLibrary({ folders: [] })).toBeNull();
    const lib = cleanLibrary({ active: "zzz", folders: [{ id: "a", name: "", icon: "foguete", brushes: ["p", "p", 3] }, { id: "a" }, { id: "b", brushes: ["p", "q"], open: false }] });
    expect(lib).toEqual({ version: 1, active: "a", folders: [{ id: "a", name: "Pasta", icon: "folder", brushes: ["p"], open: true }, { id: "b", name: "Pasta", icon: "folder", brushes: ["q"], open: false }] });
  });
});
