import { describe, expect, it } from "vitest";
import { mergeDb, removeRecords, setArtPref, setProfiles, TOMB_DAYS } from "../../src/core/merge";
import { demoData } from "../../src/core/demo";
import { normalize, stamp, type Db } from "../../src/core/model";

const NOW = 1_800_000_000_000;
const base = () => demoData(NOW - 10_000);
const clone = (d: Db): Db => JSON.parse(JSON.stringify(d));
const pair = () => { const a = base(); return [a, clone(a)] as const; };
const ids = (d: Db, k: "stock" | "cart" | "wishes") => d[k].map((r) => r.id);

describe("fusion par enregistrement", () => {
  it("chacun garde les modifications de l'autre sur des articles différents", () => {
    const [a, b] = pair();
    a.stock[0].qty = 1; a.stock[0].last = stamp("lui", "modifié", NOW - 100);
    b.stock[1].qty = 2; b.stock[1].last = stamp("elle", "modifié", NOW - 50);
    const { db } = mergeDb(a, b, { now: NOW });
    expect(db.stock[0].qty).toBe(1);
    expect(db.stock[1].qty).toBe(2);
  });
  it("même article : la plus récente gagne, et ma modification perdue est signalée", () => {
    const [a, b] = pair();
    a.stock[0].qty = 1; a.stock[0].last = stamp("lui", "modifié", NOW - 100);
    b.stock[0].qty = 2; b.stock[0].last = stamp("elle", "modifié", NOW - 50);
    const r = mergeDb(a, b, { now: NOW, since: NOW - 1000 });
    expect(r.db.stock[0].qty).toBe(2);
    expect(r.lost).toHaveLength(1);
    expect(r.lost[0]).toMatchObject({ coll: "stock", mine: { qty: 1 } });
    expect(mergeDb(a, b, { now: NOW, since: NOW - 10 }).lost).toEqual([]);
  });
  it("un ajout de l'autre apparaît, à sa place relative", () => {
    const [a, b] = pair();
    b.wishes.unshift({ ...b.wishes[0], id: "new", title: "Nouvelle envie", last: stamp("elle", "ajouté", NOW - 5) });
    a.wishes.unshift({ ...a.wishes[0], id: "mine", title: "La mienne", last: stamp("lui", "ajouté", NOW - 6) });
    const { db } = mergeDb(a, b, { now: NOW });
    expect(ids(db, "wishes").slice(0, 3)).toEqual(["new", "mine", "w1"]);
  });
  it("une suppression (tombstone) gagne sur une version plus ancienne", () => {
    const [a, b] = pair();
    removeRecords(a, "cart", ["c1"], NOW - 10);
    const { db } = mergeDb(a, b, { now: NOW });
    expect(ids(db, "cart")).not.toContain("c1");
    expect(mergeDb(b, a, { now: NOW }).db.cart.map((c) => c.id)).not.toContain("c1");
  });
  it("une modification POSTÉRIEURE à la suppression fait revenir l'article (jamais de disparition silencieuse)", () => {
    const [a, b] = pair();
    removeRecords(a, "stock", ["s1"], NOW - 100);
    b.stock[0].qty = 999; b.stock[0].last = stamp("elle", "modifié", NOW - 10);
    const { db } = mergeDb(a, b, { now: NOW });
    expect(db.stock.find((s) => s.id === "s1")?.qty).toBe(999);
  });
  it("les tombstones trop vieilles sont purgées", () => {
    const [a, b] = pair();
    removeRecords(a, "cart", ["c1"], NOW - (TOMB_DAYS + 1) * 86_400_000);
    removeRecords(a, "cart", ["c2"], NOW - 1);
    const { db } = mergeDb(a, b, { now: NOW });
    expect(Object.keys(db.deleted!)).toEqual(["cart:c2"]);
  });
  it("le contenu converge quel que soit l'ordre de fusion", () => {
    const [a, b] = pair();
    a.stock[2].qty = 5; a.stock[2].last = stamp("lui", "modifié", NOW - 30);
    b.stock[2].qty = 6; b.stock[2].last = stamp("elle", "modifié", NOW - 30); // égalité parfaite
    removeRecords(b, "wishes", ["w3"], NOW - 20);
    setArtPref(a, "pennes", "gants", NOW - 40);
    setArtPref(b, "pennes", "", NOW - 35);
    const ab = mergeDb(a, b, { now: NOW }).db, ba = mergeDb(b, a, { now: NOW }).db;
    const content = (d: Db) => JSON.stringify([...d.stock].sort((x, y) => x.id.localeCompare(y.id))) + JSON.stringify(d.artPrefs) + ids(d, "wishes").sort();
    expect(content(ab)).toBe(content(ba));
    expect(ab.artPrefs).toEqual({});
  });
  it("prénoms : le plus récent ; profil actif : celui de l'appareil", () => {
    const [a, b] = pair();
    a.activeProfile = "lui"; b.activeProfile = "elle";
    setProfiles(b, { lui: "Théo", elle: "Camille" }, NOW - 1);
    const { db } = mergeDb(a, b, { now: NOW });
    expect(db.profiles).toEqual({ lui: "Théo", elle: "Camille" });
    expect(db.activeProfile).toBe("lui");
  });
});

describe("migration (normalize)", () => {
  it("un carnet sans prix, enseignes ni artPrefs se charge", () => {
    const old: any = clone(base());
    delete old.prices; delete old.stores; delete old.artPrefs;
    const db = normalize(old)!;
    expect(db).not.toBeNull();
    expect(db.prices).toEqual([]);
    expect(db.stores).toEqual([]);
    expect(db.artPrefs).toEqual({});
  });
  it("refuse un fichier qui n'est pas un carnet", () => {
    expect(normalize(null)).toBeNull();
    expect(normalize({ version: 2 })).toBeNull();
    expect(normalize({ version: 1, profiles: {}, stock: [] })).toBeNull();
  });
  it("ramène une unité inconnue à « unité »", () => {
    const d: any = clone(base());
    d.stock[0].unit = "tonne";
    expect(normalize(d)!.stock[0].unit).toBe("unité");
  });
});
