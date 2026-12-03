import { describe, expect, it } from "vitest";
import { addToLine, cartEntryFor, decrement, findInCart, increment, isLow, parseThreshold, putAway, sameLine, suggestedQty } from "../../src/core/stock";
import { fromFiles, toFiles } from "../../src/core/sync";
import { nameKey, plain, safeUrl } from "../../src/core/text";
import { demoData } from "../../src/core/demo";
import { stamp, type StockItem, type CartItem } from "../../src/core/model";

const item = (o: Partial<StockItem>): StockItem => ({
  id: "x", name: "Pennes", category: "Épicerie salée", qty: 0, unit: "g", threshold: 0, note: "", last: stamp("lui", "ajouté", 1), ...o,
});
const line = (o: Partial<CartItem>): CartItem => ({
  id: "c", name: "Pennes", category: "Épicerie salée", qty: 1, unit: "g", checked: true, last: stamp("elle", "ajouté", 1), ...o,
});

describe("nameKey", () => {
  it("ignore accents, casse, œ et pluriel des mots de plus de 3 lettres", () => {
    expect(plain("  Œufs Frais ")).toBe("oeufs frais");
    expect(nameKey("Œufs")).toBe(nameKey("oeuf"));
    expect(nameKey("Tomates concassées")).toBe(nameKey("tomate concassee"));
    expect(nameKey("Choux")).toBe("chou");
    expect(nameKey("riz")).toBe("riz"); // 3 lettres : on ne touche pas
    expect(nameKey("Pâtes")).toBe("pate");
  });
});

describe("isLow", () => {
  it("seuil vide ≠ seuil 0", () => {
    expect(isLow({ qty: 0, threshold: null })).toBe(false); // seuil vide : jamais d'alerte, même à 0
    expect(isLow({ qty: 0, threshold: undefined })).toBe(false);
    expect(isLow({ qty: 0, threshold: 0 })).toBe(true); // seuil 0 : alerte à 0
    expect(isLow({ qty: 2, threshold: 2 })).toBe(true);
    expect(isLow({ qty: 3, threshold: 2 })).toBe(false);
  });
  it("formulaire : vide → null, 0 → 0", () => {
    expect(parseThreshold("")).toBeNull();
    expect(parseThreshold("   ")).toBeNull();
    expect(parseThreshold("0")).toBe(0);
    expect(parseThreshold("1,5")).toBe(1.5);
    expect(parseThreshold("abc")).toBeNaN();
  });
  it("null survit à l'aller-retour JSON / Drive", () => {
    const db = demoData(1);
    db.stock[0].threshold = null;
    const back = fromFiles(toFiles(db).carnet, toFiles(db).photos)!;
    expect(back.stock[0].threshold).toBeNull();
    expect(back.stock.find((s) => s.id === "s15")!.threshold).toBeNull();
  });
  it("épuisé ou sous le seuil", () => {
    expect(isLow({ qty: 0, threshold: 0 })).toBe(true);
    expect(isLow({ qty: 200, threshold: 200 })).toBe(true);
    expect(isLow({ qty: 201, threshold: 200 })).toBe(false);
    expect(isLow({ qty: 5, threshold: 0 })).toBe(false);
  });
});

describe("envoi au panier", () => {
  it("quantité suggérée = max(RESTOCK, ceil(max(0, 2·seuil − qty)/base)·base)", () => {
    expect(suggestedQty({ qty: 150, threshold: 200, unit: "g" })).toBe(500); // 250 → 1×500
    expect(suggestedQty({ qty: 0, threshold: 800, unit: "g" })).toBe(2000); // 1600 → 4×500
    expect(suggestedQty({ qty: 1, threshold: 1, unit: "L" })).toBe(1);
    expect(suggestedQty({ qty: 0.2, threshold: 1.5, unit: "kg" })).toBe(3); // 2.8 → 3
    expect(suggestedQty({ qty: 9, threshold: 0, unit: "unité" })).toBe(1);
    expect(suggestedQty({ qty: 0, threshold: null, unit: "g" })).toBe(500); // sans seuil : compte comme 0
  });
  it("crée une ligne de panier avec la marque seulement si elle est imposée", () => {
    const e = cartEntryFor(item({ qty: 150, threshold: 200, brand: "Panzani", strict: false }), "elle");
    expect(e).toMatchObject({ qty: 500, unit: "g", brand: "", strict: false, checked: false, storeId: "" });
    expect(cartEntryFor(item({ brand: "Panzani", strict: true }), "elle").brand).toBe("Panzani");
  });
  it("retrouve l'article déjà au panier (non coché, même nom, marque si imposée)", () => {
    const cart = [line({ id: "a", name: "pennes", checked: false })];
    expect(findInCart(cart, { name: "Pennes" })?.id).toBe("a");
    expect(findInCart([line({ checked: true })], { name: "Pennes" })).toBeUndefined();
    expect(findInCart(cart, { name: "Pennes", strict: true, brand: "Panzani" })).toBeUndefined();
  });
});

describe("boutons + / −", () => {
  it("jamais de quantité négative", () => {
    const s = item({ qty: 30, unit: "g" });
    decrement(s, "lui");
    expect(s.qty).toBe(0);
    expect(s.last.verb).toBe("modifié");
  });
  it("pas personnalisés", () => {
    const s = item({ qty: 500, unit: "ml", stepUp: { value: 1, unit: "L" }, stepDown: { value: 100, unit: "ml" } });
    increment(s, "elle");
    expect(s.qty).toBe(1500);
    decrement(s, "elle");
    expect(s.qty).toBe(1400);
  });
});

describe("marques et lignes", () => {
  it("mêmes nom et famille = même ligne, toutes marques confondues", () => {
    expect(sameLine({ name: "Pennes", unit: "g", brand: "Panzani" }, { name: "pennes", unit: "kg", brand: "Lustucru" })).toBe(true);
    expect(sameLine({ name: "Pennes", unit: "g" }, { name: "Pennes", unit: "paquet" })).toBe(false);
  });
  it("une marque gardée à part ne se mélange pas", () => {
    expect(sameLine({ name: "Pennes", unit: "g", strict: true, brand: "Panzani" }, { name: "Pennes", unit: "g" })).toBe(false);
    expect(sameLine({ name: "Pennes", unit: "g", strict: true, brand: "Panzani" }, { name: "Pennes", unit: "g", strict: true, brand: "panzani" })).toBe(true);
  });
  it("200 g Lustucru + 300 g Panzani = 500 g de pennes, sans marque", () => {
    const s = item({ qty: 200, brand: "Lustucru" });
    addToLine(s, { qty: 300, unit: "g", brand: "Panzani", note: "", threshold: 0 }, stamp("elle", "ajouté"));
    expect(s.qty).toBe(500);
    expect(s.brand).toBe("");
  });
  it("le regroupement complète note et seuil vides", () => {
    const s = item({ qty: 1, unit: "kg" });
    addToLine(s, { qty: 250, unit: "g", note: "bio", threshold: 0.5 }, stamp("elle", "ajouté"));
    expect(s).toMatchObject({ qty: 1.25, note: "bio", threshold: 0.5 });
  });
});

describe("ranger les courses (putAway)", () => {
  it("fusionne par nom + famille, convertit, crée sinon, et vide les cochés avec tombstones", () => {
    const db = demoData(1_000);
    db.cart.forEach((c) => (c.checked = ["c1", "c3", "c6"].includes(c.id))); // café 500 g, lait 2 L, papier toilette
    const r = putAway(db, "lui", 5_000);
    expect(r).toEqual({ added: 2, created: 1 });
    expect(db.stock.find((s) => s.id === "s10")!.qty).toBe(720); // 220 g + 500 g
    expect(db.stock.find((s) => s.id === "s5")!.qty).toBe(3); // 1 L + 2 L
    const pq = db.stock.find((s) => s.name === "Papier toilette")!;
    expect(pq).toMatchObject({ qty: 1, unit: "paquet", threshold: null }); // créé sans seuil
    expect(db.cart.map((c) => c.id)).toEqual(["c2", "c4", "c5"]);
    expect(db.deleted).toEqual({ "cart:c1": 5_000, "cart:c3": 5_000, "cart:c6": 5_000 });
  });
  it("préfère la ligne dans la même unité, sinon convertit", () => {
    const db = demoData(1);
    db.stock = [item({ id: "a", unit: "kg", qty: 1 }), item({ id: "b", unit: "g", qty: 100 })];
    db.cart = [line({ qty: 400, unit: "g" })];
    putAway(db, "lui");
    expect(db.stock.find((s) => s.id === "b")!.qty).toBe(500);
    expect(db.stock.find((s) => s.id === "a")!.qty).toBe(1);
    db.stock = [item({ id: "a", unit: "kg", qty: 1 })];
    db.cart = [line({ qty: 400, unit: "g" })];
    putAway(db, "lui");
    expect(db.stock[0].qty).toBe(1.4);
  });
  it("une marque différente efface la marque de la ligne, sauf marque gardée à part", () => {
    const db = demoData(1);
    db.stock = [item({ id: "a", qty: 100, brand: "Lustucru" })];
    db.cart = [line({ qty: 100, brand: "Panzani" })];
    putAway(db, "lui");
    expect(db.stock[0].brand).toBe("");
  });
});

describe("liens des envies", () => {
  it("normalise ou refuse", () => {
    expect(safeUrl("")).toBe("");
    expect(safeUrl("lac-annecy.com")).toBe("https://lac-annecy.com/");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("http://localhost")).toBeNull();
  });
});
