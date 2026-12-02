import { describe, expect, it } from "vitest";
import { cartOffers, ensureStore, estimate, isOld, offers, perBase, plan, productKey, recordsFor, storeColor, trend } from "../../src/core/prices";
import { demoData } from "../../src/core/demo";
import { today } from "../../src/core/format";
import type { PriceRecord } from "../../src/core/model";

const NOW = new Date(2026, 11, 2, 12).getTime();
const db = () => demoData(NOW);
const rec = (o: Partial<PriceRecord>): PriceRecord => ({
  id: "r", name: "Pennes", brand: "", storeId: "m1", price: 1, qty: 500, unit: "g", date: today(0, NOW), last: { by: "lui", verb: "ajouté", at: 1 }, ...o,
});

describe("prix unitaire", () => {
  it("€/kg, €/L, €/unité", () => {
    expect(perBase({ price: 1, qty: 500, unit: "g" })).toBe(2);
    expect(perBase({ price: 2.15, qty: 1, unit: "kg" })).toBe(2.15);
    expect(perBase({ price: 0.99, qty: 1, unit: "L" })).toBe(0.99);
    expect(perBase({ price: 3, qty: 250, unit: "ml" })).toBe(12);
    expect(perBase({ price: 2.19, qty: 1, unit: "unité" })).toBe(2.19);
  });
  it("un produit = nom + famille : 500 g et 1 kg de pennes se comparent", () => {
    expect(productKey({ name: "Pennes", unit: "g" })).toBe(productKey({ name: "pennes", unit: "kg" }));
    expect(productKey({ name: "Pennes", unit: "g" })).not.toBe(productKey({ name: "Pennes", unit: "paquet" }));
  });
});

describe("offres en cours", () => {
  it("dernier relevé par enseigne + marque, du moins cher au plus cher", () => {
    const d = db();
    const list = offers(recordsFor(d.prices, productKey({ name: "Pennes", unit: "g" })), d.stores);
    expect(list.map((r) => [r.storeId, r.brand, r.price])).toEqual([
      ["m2", "Lustucru", 0.99], ["m3", "Panzani", 2.15], ["m1", "Panzani", 1.09], ["m1", "Lustucru", 1.29], ["m2", "Panzani", 1.35],
    ]);
  });
  it("exclut les enseignes retirées", () => {
    const d = db();
    d.stores.find((s) => s.id === "m2")!.hidden = true;
    const list = offers(recordsFor(d.prices, productKey({ name: "Pennes", unit: "g" })), d.stores);
    expect(list.some((r) => r.storeId === "m2")).toBe(false);
  });
  it("tendance par rapport au relevé précédent de la même enseigne et marque", () => {
    const d = db();
    const latest = d.prices.find((r) => r.id === "d1")!; // Panzani Lidl 1,09 après 0,99
    expect(trend(latest, d.prices)).toBe(10.1);
    expect(trend(d.prices.find((r) => r.id === "d0")!, d.prices)).toBeNull();
    expect(trend(d.prices.find((r) => r.id === "d4")!, d.prices)).toBe(-5.7);
  });
  it("relevé périmé au-delà de 90 jours", () => {
    expect(isOld(rec({ date: today(91, NOW) }), NOW)).toBe(true);
    expect(isOld(rec({ date: today(90, NOW) }), NOW)).toBe(false);
  });
  it("la couleur suit l'enseigne", () => {
    const d = db();
    expect(storeColor(d.stores, "m1")).toBe("#338ced");
    expect(storeColor(d.stores, "m4")).toBe("#d28e05");
    expect(storeColor(d.stores, "zz")).toBe("#A8A298");
  });
});

describe("panier par enseigne", () => {
  it("le moins cher relevé, ou l'enseigne choisie ; estimation au prorata", () => {
    const d = db();
    const cafe = d.cart.find((c) => c.id === "c1")!;
    const p = plan(cafe, d.prices, d.stores);
    expect(p).toMatchObject({ storeId: "m1", chosen: false });
    expect(Math.round(estimate(cafe, p.offer!) * 100) / 100).toBe(6.99);
    const chosen = plan({ ...cafe, storeId: "m2" }, d.prices, d.stores);
    expect(chosen).toMatchObject({ storeId: "m2", chosen: true });
    expect(chosen.offer!.price).toBe(8.2);
    expect(plan({ ...cafe, name: "Truffes" }, d.prices, d.stores)).toMatchObject({ storeId: "", offer: undefined });
  });
  it("une marque imposée ne prend que ses prix", () => {
    const d = db();
    const strict = cartOffers({ name: "Pennes", unit: "g", strict: true, brand: "Lustucru" }, d.prices, d.stores);
    expect(new Set(strict.map((r) => r.brand))).toEqual(new Set(["Lustucru"]));
  });
});

describe("enseignes", () => {
  it("retrouve par nom (et fait revenir une retirée), sinon crée", () => {
    const d = db();
    d.stores[0].hidden = true;
    expect(ensureStore(d.stores, " lidl ")).toBe("m1");
    expect(d.stores[0].hidden).toBe(false);
    const id = ensureStore(d.stores, "Biocoop");
    expect(d.stores.at(-1)).toEqual({ id, name: "Biocoop" });
  });
});
