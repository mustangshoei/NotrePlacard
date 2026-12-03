/* Données de démonstration (identiques au prototype V2). Les prix sont inventés et marqués demo:true. */
import { today } from "./format";
import { defaultSubcategories, type CartItem, type Db, type ProfileId, type StockItem, type Wish } from "./model";
import type { Unit } from "./units";

export function demoPrices(now = Date.now()): Pick<Db, "stores" | "prices"> {
  const stores = [{ id: "m1", name: "Lidl" }, { id: "m2", name: "Carrefour" }, { id: "m3", name: "Leclerc" }, { id: "m4", name: "Intermarché" }];
  const rows: [string, string, string, number, number, Unit, number][] = [
    ["Pennes", "Panzani", "m1", .99, 500, "g", 62], ["Pennes", "Panzani", "m1", 1.09, 500, "g", 12], ["Pennes", "Lustucru", "m1", 1.29, 500, "g", 12],
    ["Pennes", "Lustucru", "m2", 1.05, 500, "g", 70], ["Pennes", "Lustucru", "m2", .99, 500, "g", 8], ["Pennes", "Panzani", "m2", 1.35, 500, "g", 8],
    ["Pennes", "Panzani", "m3", 2.29, 1, "kg", 40], ["Pennes", "Panzani", "m3", 2.15, 1, "kg", 4],
    ["Café en grains", "", "m1", 6.99, 500, "g", 15], ["Café en grains", "", "m3", 7.20, 500, "g", 55], ["Café en grains", "", "m3", 7.49, 500, "g", 6], ["Café en grains", "", "m2", 8.20, 500, "g", 8],
    ["Lait demi-écrémé", "", "m1", .99, 1, "L", 12], ["Lait demi-écrémé", "", "m3", 1.05, 1, "L", 4],
    ["Beurre demi-sel", "", "m2", 2.45, 1, "unité", 8], ["Beurre demi-sel", "", "m1", 2.19, 1, "unité", 12],
    ["Tagliatelles", "", "m4", 1.39, 500, "g", 20], ["Tagliatelles", "", "m2", 1.59, 500, "g", 8],
    ["Clémentines", "", "m1", 2.49, 1, "kg", 5],
  ];
  return {
    stores,
    prices: rows.map(([name, brand, storeId, price, qty, unit, age], n) => ({
      id: "d" + n, name, brand, storeId, price, qty, unit, date: today(age, now), demo: true,
      last: { by: (n % 2 ? "lui" : "elle") as ProfileId, verb: "ajouté", at: n },
    })),
  };
}

export function demoData(now = Date.now()): Db {
  const mark = (by: ProfileId, verb = "ajouté") => ({ by, verb, at: now });
  /* sous-catégories de démo : ids fixes de la liste de départ (« sc-frais-fromages »…) */
  const SUB: Record<string, string> = {
    s1: "sc-epicerie-salee-pates", s2: "sc-epicerie-salee-pates", s14: "sc-epicerie-salee-pates", s3: "sc-epicerie-salee-riz-feculents",
    s4: "sc-epicerie-salee-conserves", s5: "sc-frais-laitiers-yaourts", s6: "sc-frais-oeufs", s7: "sc-frais-fromages",
    s8: "sc-sucre-chocolat-confiseries", s15: "sc-frais-viandes-poissons", c2: "sc-frais-laitiers-yaourts", c3: "sc-frais-laitiers-yaourts",
    c5: "sc-epicerie-salee-pates",
  };
  const sub = (id: string) => (SUB[id] ? { subcategory: SUB[id] } : {});
  const S = (id: string, name: string, category: string, qty: number, unit: Unit, threshold: number | null, by: ProfileId, note = "", verb?: string): StockItem =>
    ({ id, name, category, ...sub(id), qty, unit, threshold, note, last: mark(by, verb) });
  const C = (id: string, name: string, category: string, qty: number, unit: Unit, by: ProfileId, checked = false): CartItem =>
    ({ id, name, category, ...sub(id), qty, unit, checked, last: mark(by) });
  const W = (id: string, title: string, listId: string, price: number | null, url: string, note: string, fav: boolean, done: boolean, by: ProfileId): Wish =>
    ({ id, title, listId, price, url, note, fav, done, last: mark(by) });
  return {
    version: 1, updatedAt: now, activeProfile: "elle",
    ...demoPrices(now), artPrefs: {}, subcategories: defaultSubcategories(),
    profiles: { lui: "Lui", elle: "Elle" },
    stock: [
      S("s1", "Coquillettes", "Épicerie salée", 450, "g", 250, "elle", "Pour les soirs de flemme, avec beaucoup de comté."),
      S("s2", "Tagliatelles", "Épicerie salée", 150, "g", 200, "lui", "", "modifié"),
      S("s3", "Riz basmati", "Épicerie salée", 1.2, "kg", .5, "lui"),
      S("s4", "Tomates concassées", "Épicerie salée", 2, "boîte", 2, "elle"),
      S("s5", "Lait demi-écrémé", "Frais", 1, "L", 1, "lui", "", "modifié"),
      S("s6", "Œufs", "Frais", 8, "unité", 4, "elle", "Ceux du marché du samedi."),
      S("s7", "Comté 12 mois", "Frais", 180, "g", 100, "lui"),
      S("s8", "Chocolat noir", "Sucré", 1, "unité", 2, "elle", "Réserve de secours. Ne pas juger."),
      S("s9", "Farine de blé T55", "Sucré", 800, "g", 300, "elle"),
      S("s10", "Café en grains", "Boissons", 220, "g", 250, "lui", "Torréfaction du quartier."),
      S("s11", "Jus de pomme", "Boissons", 750, "ml", 500, "elle"),
      S("s12", "Liquide vaisselle", "Maison", 300, "ml", 200, "lui"),
      S("s13", "Éponges", "Maison", 3, "unité", 2, "elle"),
      S("s14", "Pennes", "Épicerie salée", 500, "g", 200, "lui"),
      S("s15", "Steak haché", "Frais", 0, "unité", null, "lui", "Pas de seuil : on en rachète quand on veut."),
    ],
    cart: [
      C("c1", "Café en grains", "Boissons", 500, "g", "lui"),
      C("c2", "Beurre demi-sel", "Frais", 1, "unité", "elle"),
      C("c3", "Lait demi-écrémé", "Frais", 2, "L", "elle"),
      C("c4", "Clémentines", "Fruits & légumes", 1, "kg", "lui"),
      C("c5", "Tagliatelles", "Épicerie salée", 500, "g", "elle"),
      C("c6", "Papier toilette", "Maison", 1, "paquet", "lui"),
    ],
    lists: [{ id: "l1", name: "Maison & Déco" }, { id: "l2", name: "Sorties & Restos" }, { id: "l3", name: "Idées Cadeaux" }, { id: "l4", name: "Projets" }],
    wishes: [
      W("w1", "Lampe champignon pour le salon", "l1", 69, "", "En verre ambré, à poser près du canapé.", true, false, "elle"),
      W("w2", "Tester la cantine japonaise du coin", "l2", 45, "", "Réserver un jeudi, le week-end c'est plein.", true, false, "lui"),
      W("w3", "Cours de poterie à deux", "l3", 90, "", "Idée de Noël pour nous deux.", false, false, "elle"),
      W("w4", "Week-end à Annecy au printemps", "l4", 320, "https://www.lac-annecy.com", "Vélo autour du lac si le genou suit.", false, false, "lui"),
      W("w5", "Repeindre l'entrée en vert sauge", "l4", 55, "", "Prévoir ruban de masquage et bâche.", false, false, "elle"),
      W("w6", "Affiches encadrées pour le couloir", "l1", null, "", "", false, true, "lui"),
    ],
  };
}

/** Carnet vide d'un vrai couple : pas de démo, quatre sous-listes d'envies pour démarrer. */
export function emptyDb(now = Date.now()): Db {
  const list = (id: string, name: string) => ({ id, name, last: { by: "lui" as ProfileId, verb: "ajouté", at: now } });
  const t = now.toString(36);
  return {
    version: 1, updatedAt: now, activeProfile: "lui",
    profiles: { lui: "Lui", elle: "Elle" },
    stores: [], prices: [], stock: [], cart: [], wishes: [], artPrefs: {}, subcategories: defaultSubcategories(),
    lists: [list(`l1${t}`, "Maison & Déco"), list(`l2${t}`, "Sorties & Restos"), list(`l3${t}`, "Idées Cadeaux"), list(`l4${t}`, "Projets")],
  };
}
