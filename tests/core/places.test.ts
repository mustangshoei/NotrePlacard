import { describe, expect, it } from "vitest";
import { activeSubs, autoFile, ensureSub, groupByPlace, suggestSub } from "../../src/core/places";
import { defaultSubcategories, normalize, stamp, type StockItem } from "../../src/core/model";
import { demoData, emptyDb } from "../../src/core/demo";
import { mergeDb } from "../../src/core/merge";
import { cartEntryFor, putAway } from "../../src/core/stock";

const subs = defaultSubcategories();
const it_ = (name: string, category: string, subcategory?: string) => ({ name, category, ...(subcategory ? { subcategory } : {}) });

describe("sous-catégories de départ", () => {
  it("ids fixes : deux appareils créent exactement les mêmes", () => {
    expect(defaultSubcategories()).toEqual(defaultSubcategories());
    expect(subs.find((s) => s.name === "Fromages")!.id).toBe("sc-frais-fromages");
    expect(new Set(subs.map((s) => s.id)).size).toBe(subs.length);
  });
  it("Frais et Surgelés ont chacun leurs « Viandes & poissons »", () => {
    expect(activeSubs(subs, "Frais").map((s) => s.name)).toContain("Viandes & poissons");
    expect(activeSubs(subs, "Surgelés").map((s) => s.name)).toContain("Viandes & poissons");
    expect(activeSubs(subs, "Boissons")).toEqual([]);
  });
  it("un carnet ancien se charge sans sous-catégorie et reçoit la liste de départ", () => {
    const old = JSON.parse(JSON.stringify(demoData(1)));
    delete old.subcategories;
    old.stock.forEach((s: StockItem) => delete s.subcategory);
    const db = normalize(old)!;
    expect(db.subcategories).toEqual(subs);
    expect(db.stock.every((s) => s.subcategory === undefined)).toBe(true);
  });
  it("deux carnets migrés chacun de leur côté fusionnent sans doublon", () => {
    const a = emptyDb(1), b = emptyDb(2);
    expect(mergeDb(a, b).db.subcategories).toHaveLength(subs.length);
  });
});

describe("sections : catégories puis sous-catégories", () => {
  const items = [
    it_("Steak", "Frais", "sc-frais-viandes-poissons"), it_("Comté", "Frais", "sc-frais-fromages"), it_("Lait", "Frais"),
    it_("Pâtes", "Épicerie salée", "sc-epicerie-salee-pates"), it_("Bougie", "Maison"), it_("Truc", "Catégorie perso"),
    it_("Orphelin", "Frais", "sc-epicerie-salee-pates"), // sous-catégorie d'une autre catégorie : rangé « sans »
  ];
  const sections = groupByPlace(items, subs);
  it("ordre de CATEGORIES, catégories vides masquées, inconnues à la fin", () => {
    expect(sections.map((s) => s.category)).toEqual(["Épicerie salée", "Frais", "Maison", "Catégorie perso"]);
  });
  it("les articles sans sous-catégorie d'abord, puis les sous-catégories dans l'ordre de la liste", () => {
    const frais = sections.find((s) => s.category === "Frais")!;
    expect(frais.loose.map((i) => i.name)).toEqual(["Lait", "Orphelin"]);
    expect(frais.subs.map((g) => g.sub.name)).toEqual(["Viandes & poissons", "Fromages"]);
    expect(frais.count).toBe(4);
  });
});

describe("ajout, archivage, suggestion", () => {
  it("ensureSub ajoute, ou fait revenir une archivée du même nom", () => {
    const db = emptyDb(1);
    const id = ensureSub(db, "Boissons", "Sirops", "lui", 5);
    expect(activeSubs(db.subcategories, "Boissons").map((s) => s.id)).toEqual([id]);
    db.subcategories.find((s) => s.id === id)!.hidden = true;
    expect(activeSubs(db.subcategories, "Boissons")).toEqual([]);
    expect(ensureSub(db, "Boissons", "sirops", "elle", 6)).toBe(id);
    expect(activeSubs(db.subcategories, "Boissons")).toHaveLength(1);
  });
  it("suggestion d'après le catalogue, seulement dans la bonne catégorie", () => {
    expect(suggestSub(subs, "Steak haché", "Frais")?.id).toBe("sc-frais-viandes-poissons");
    expect(suggestSub(subs, "Parmesan", "Frais")?.id).toBe("sc-frais-fromages");
    expect(suggestSub(subs, "Spaghetti", "Épicerie salée")?.id).toBe("sc-epicerie-salee-pates");
    expect(suggestSub(subs, "Steak haché", "Surgelés")).toBeUndefined();
  });
  it("« Ranger automatiquement » ne remplit que les articles sans sous-catégorie", () => {
    const db = demoData(1);
    db.stock.push({ id: "n1", name: "Parmesan", category: "Frais", qty: 1, unit: "unité", threshold: null, note: "", last: stamp("lui", "ajouté", 1) });
    db.stock.find((s) => s.id === "s7")!.subcategory = "sc-frais-traiteur"; // choix fait à la main : on n'y touche pas
    const n = autoFile(db, "elle", 9);
    expect(db.stock.find((s) => s.id === "n1")!.subcategory).toBe("sc-frais-fromages");
    expect(db.stock.find((s) => s.id === "s7")!.subcategory).toBe("sc-frais-traiteur");
    expect(n).toBeGreaterThanOrEqual(1);
    expect(autoFile(db, "elle", 10)).toBe(0);
  });
});

describe("panier : la sous-catégorie suit l'article", () => {
  it("envoyée au panier, puis conservée en rangeant les courses", () => {
    const db = demoData(1);
    const steak = db.stock.find((s) => s.id === "s15")!;
    const entry = cartEntryFor(steak, "lui");
    expect(entry.subcategory).toBe("sc-frais-viandes-poissons");
    db.stock = db.stock.filter((s) => s.id !== "s15");
    db.cart = [{ ...entry, checked: true }];
    putAway(db, "lui", 5);
    expect(db.stock.find((s) => s.name === "Steak haché")!.subcategory).toBe("sc-frais-viandes-poissons");
  });
  it("une ligne existante sans sous-catégorie prend celle du panier", () => {
    const db = demoData(1);
    db.stock.find((s) => s.id === "s10")!.subcategory = undefined;
    db.cart = [{ id: "c", name: "Café en grains", category: "Boissons", qty: 1, unit: "kg", checked: true, subcategory: "sc-x", last: stamp("lui", "ajouté", 1) }];
    putAway(db, "lui", 5);
    expect(db.stock.find((s) => s.id === "s10")!.subcategory).toBe("sc-x");
  });
});
