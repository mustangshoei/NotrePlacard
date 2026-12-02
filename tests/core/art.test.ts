import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { artChoices, artFor, CATALOG } from "../../src/core/art";

describe("catalogue", () => {
  it("120 dessins, chacun avec ses deux fichiers SVG", () => {
    expect(CATALOG).toHaveLength(120);
    for (const dir of ["avec-fond", "transparent"]) {
      const files = new Set(readdirSync(`assets/illustrations/${dir}`));
      expect(CATALOG.filter((e) => !files.has(`${e.key}.svg`))).toEqual([]);
    }
  });
});

describe("artFor : photo → choix → mémoire → mot-clé → rayon → panier", () => {
  const photo = "data:image/jpeg;base64,AAAA";
  it("photo d'abord", () => {
    expect(artFor({ name: "Lait", photo, art: "gants" })).toEqual({ key: "", how: "photo" });
  });
  it("une photo mal formée est ignorée", () => {
    expect(artFor({ name: "x", photo: "javascript:alert(1)", art: "gants" }).how).toBe("choisi");
  });
  it("choix manuel", () => {
    expect(artFor({ name: "Lait", art: "gants" })).toEqual({ key: "gants", how: "choisi" });
  });
  it("mémoire par nameKey, sauf noMemo", () => {
    const prefs = { "oeuf": "gants" };
    expect(artFor({ name: "Œufs" }, prefs)).toEqual({ key: "gants", how: "memo" });
    expect(artFor({ name: "Œufs", noMemo: true }, prefs).how).toBe("mot");
  });
  it("mot-clé selon l'ordre du catalogue (le plus précis d'abord)", () => {
    expect(artFor({ name: "Tablettes lave-vaisselle" }).key).toBe("tablettes");
    expect(artFor({ name: "Serviettes hygiéniques" }).key).toBe("protections");
    expect(artFor({ name: "Serviettes en papier" }).key).toBe("serviettespapier");
  });
  it("défaut du rayon, puis panier", () => {
    expect(artFor({ name: "Zzz", category: "Boissons" })).toEqual({ key: "bouteille", how: "defaut" });
    expect(artFor({ name: "Zzz", category: "Frais" })).toEqual({ key: "panier", how: "defaut" });
  });
  it("un dessin inconnu (supprimé) ne bloque pas la résolution", () => {
    expect(artFor({ name: "Zzz", art: "nexistepas", category: "Sucré" }).key).toBe("sachet");
  });
});

describe("sélecteur de dessin", () => {
  it("l'actuel en tête, puis ceux du rayon", () => {
    const list = artChoices("", "gants", "Hygiène");
    expect(list[0].key).toBe("gants");
    expect(list[1].rayon).toBe("Hygiène");
  });
  it("recherche sans accents dans le nom et les mots-clés", () => {
    expect(artChoices("pastillé", "", "").map((e) => e.key)).toContain("tablettes");
    expect(artChoices("zzzz", "", "")).toEqual([]);
  });
});
