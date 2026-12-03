import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALL_ART, artChoices, artColors, artFor, CATALOG, suggestPlace, VARIANTS } from "../../src/core/art";

describe("catalogue", () => {
  it("134 dessins, chacun avec ses deux fichiers SVG", () => {
    expect(CATALOG).toHaveLength(134);
    expect(new Set(CATALOG.map((e) => e.key)).size).toBe(CATALOG.length);
    for (const dir of ["avec-fond", "transparent"]) {
      const files = new Set(readdirSync(`assets/illustrations/${dir}`));
      expect(CATALOG.filter((e) => !files.has(`${e.key}.svg`))).toEqual([]);
    }
  });
  it("chaque mot-clé est une expression valide, sans accent (les noms sont comparés sans accents)", () => {
    for (const e of CATALOG) {
      expect(() => new RegExp(e.mots), e.key).not.toThrow();
      expect(e.mots, e.key).toBe(e.mots.normalize("NFD").replace(/[̀-ͯ]/g, ""));
    }
  });
  it("les couleurs remplacées des variantes figurent bien dans le dessin de base", () => {
    for (const [base, set] of Object.entries(VARIANTS)) {
      const svg = readFileSync(`assets/illustrations/transparent/${base}.svg`, "utf8");
      for (const olds of Object.values(set.couleurs)) for (const c of olds) expect(svg, `${base} ${c}`).toContain(c);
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
    expect(artFor({ name: "Zzz", art: "potyaourt~nexistepas", category: "Sucré" }).key).toBe("sachet");
  });
});

describe("nouveaux dessins : le plus précis l'emporte", () => {
  const cases: [string, string][] = [
    ["Pâtes spaghetti", "spaghetti"], ["Torsades", "torsades"], ["Fusilli", "torsades"], ["Céréales chocolat", "cerealeschoco"],
    ["Chocolat en poudre", "chocopoudre"], ["Cacao", "chocopoudre"], ["Yaourt pistache", "potyaourt~pistache"],
    ["Yaourts fraise x8", "potyaourt~fraise"], ["Yaourt", "potyaourt"], ["Yaourt citron", "potyaourt~citron"],
    ["Cordon bleu de dinde", "cordonbleu"], ["Escalope de poulet", "escalope"], ["Blanc de poulet", "escalope"],
    ["Parmesan râpé", "parmesan"], ["Kiri", "kiri"], ["Gruyère râpé", "fromagerape"], ["Emmental râpé", "fromagerape"],
    ["Coquillettes", "coquilles"], ["Macaroni", "macaroni"], ["Tagliatelles", "nids"], ["Nouilles chinoises", "nouilles"],
    ["Pâtes", "coquillettes"], ["Pennes", "coquillettes"], ["Céréales", "cereales"], ["Chocolat noir", "chocolat"],
    ["Poulet rôti", "poulet"], ["Comté 12 mois", "fromage"], ["Tortillas", "panier"], ["Faisselle", "yaourt"],
  ];
  it.each(cases)("%s → %s", (name, key) => {
    expect(artFor({ name, category: "Frais" }).key).toBe(key);
  });
  it("les choix mémorisés (artPrefs) priment toujours", () => {
    expect(artFor({ name: "Yaourt pistache" }, { "yaourt pistache": "glace" })).toEqual({ key: "glace", how: "memo" });
    expect(artFor({ name: "Coquillettes" }, { "coquillette": "coquillettes" })).toEqual({ key: "coquillettes", how: "memo" });
  });
  it("une variante choisie ou mémorisée est reconnue", () => {
    expect(artFor({ name: "Petit pot", art: "chocopoudre~marron" })).toEqual({ key: "chocopoudre~marron", how: "choisi" });
    expect(artFor({ name: "Dessert" }, { dessert: "potyaourt~coco" })).toEqual({ key: "potyaourt~coco", how: "memo" });
  });
});

describe("variantes de couleur", () => {
  it("la variante par défaut garde la clé de base, sans remplacement", () => {
    expect(artColors("potyaourt")).toEqual({});
    expect(artColors("potyaourt~nature")).toBeNull();
  });
  it("une variante remplace le couvercle et le contenu", () => {
    const map = artColors("potyaourt~pistache")!;
    expect(Object.values(map)).toContain("#8DB255");
    expect(Object.keys(map)).toContain("#FBF5E6");
  });
  it("le pot de chocolat existe en jaune (défaut) et en marron", () => {
    expect(ALL_ART.filter((e) => e.key.startsWith("chocopoudre")).map((e) => e.key)).toEqual(["chocopoudre", "chocopoudre~marron"]);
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
  it("montre les variantes de couleur", () => {
    const keys = artChoices("yaourt", "", "Frais").map((e) => e.key);
    expect(keys).toEqual(expect.arrayContaining(["potyaourt", "potyaourt~fraise", "potyaourt~pistache", "potyaourt~cafe"]));
    expect(artChoices("pistache", "", "").map((e) => e.key)).toContain("potyaourt~pistache");
  });
});

describe("suggestion de rayon et sous-rayon", () => {
  it("d'après le nom", () => {
    expect(suggestPlace("Steak haché")).toEqual({ category: "Frais", subcategory: "Viandes & poissons" });
    expect(suggestPlace("Parmesan")).toEqual({ category: "Frais", subcategory: "Fromages" });
    expect(suggestPlace("Spaghetti")).toEqual({ category: "Épicerie salée", subcategory: "Pâtes" });
    expect(suggestPlace("Céréales")).toEqual({ category: "Sucré", subcategory: "Petit-déjeuner" });
    expect(suggestPlace("Zzz")).toBeNull();
  });
});
