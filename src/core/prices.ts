/* Comparateur de prix : prix unitaire, dernier relevé par enseigne + marque, tendance, panier par enseigne. */
import { today } from "./format";
import type { CartItem, PriceRecord, Store } from "./model";
import { brandKey, nameKey, plain, uid } from "./text";
import { BASE, FAMILY, type Family, type Unit } from "./units";

/** Couleurs validées sur fond sombre ; la couleur suit l'enseigne (son rang dans la liste). */
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"];
/** Au-delà, un relevé est « à revérifier ». */
export const OLD_DAYS = 90;

export const familyOf = (r: { unit: Unit }): Family => FAMILY[r.unit][0];
/** Un « produit » du comparateur : même nom (nameKey) et même famille d'unité. */
export const productKey = (r: { name: string; unit: Unit }) => `${nameKey(r.name)}|${familyOf(r)}`;
/** Prix ramené à l'unité de base : €/kg, €/L, €/unité… */
export const perBase = (r: { price: number; qty: number; unit: Unit }) =>
  (r.price / (r.qty * FAMILY[r.unit][1])) * BASE[familyOf(r)][1];
export const baseUnit = (r: { unit: Unit }) => BASE[familyOf(r)][0];

export const isOld = (r: { date: string }, now = Date.now()) => r.date < today(OLD_DAYS, now);
export const byDate = (a: PriceRecord, b: PriceRecord) => a.date.localeCompare(b.date) || a.last.at - b.last.at;
export const recordsFor = (prices: PriceRecord[], key: string) => prices.filter((r) => productKey(r) === key).sort(byDate);

export const storeOf = (stores: Store[], id: string | undefined) => stores.find((s) => s.id === id);
export const activeStores = (stores: Store[]) => stores.filter((s) => !s.hidden);
export const storeColor = (stores: Store[], id: string) => SERIES[stores.findIndex((s) => s.id === id)] || "#A8A298";

/** Prix en cours : dernier relevé de chaque couple enseigne + marque, enseignes retirées exclues, du moins cher au plus cher. */
export function offers(records: PriceRecord[], stores: Store[]) {
  const latest = new Map<string, PriceRecord>();
  [...records].sort(byDate).forEach((r) => latest.set(`${r.storeId}|${brandKey(r.brand)}`, r));
  return [...latest.values()]
    .filter((r) => { const s = storeOf(stores, r.storeId); return s && !s.hidden; })
    .sort((a, b) => perBase(a) - perBase(b));
}

/** Évolution en % du prix unitaire par rapport au relevé précédent (même enseigne, même marque) ; null s'il n'y en a pas. */
export function trend(r: PriceRecord, prices: PriceRecord[]): number | null {
  const same = recordsFor(prices, productKey(r)).filter((x) => x.storeId === r.storeId && brandKey(x.brand) === brandKey(r.brand));
  const previous = same[same.indexOf(r) - 1];
  if (!previous) return null;
  return Math.round((perBase(r) / perBase(previous) - 1) * 1000) / 10;
}

type Wanted = Pick<CartItem, "name" | "unit" | "brand" | "strict">;
/** Offres utilisables pour un article du panier (marque imposée respectée). */
export const cartOffers = (c: Wanted, prices: PriceRecord[], stores: Store[]) =>
  offers(recordsFor(prices, productKey(c)).filter((r) => !c.strict || brandKey(r.brand) === brandKey(c.brand)), stores);

/** Où acheter : l'enseigne choisie (si encore active), sinon la moins chère relevée. */
export function plan(c: Wanted & Pick<CartItem, "storeId">, prices: PriceRecord[], stores: Store[]) {
  const all = cartOffers(c, prices, stores);
  const s = storeOf(stores, c.storeId);
  const chosen = c.storeId && s && !s.hidden ? c.storeId : "";
  const offer = chosen ? all.find((r) => r.storeId === chosen) : all[0];
  return { storeId: chosen || offer?.storeId || "", chosen: !!chosen, offer };
}
/** Estimation au prorata de la quantité voulue (les formats en rayon peuvent différer). */
export const estimate = (c: { qty: number; unit: Unit }, offer: PriceRecord) =>
  (perBase(offer) * c.qty * FAMILY[c.unit][1]) / BASE[familyOf(c)][1];

/** Retrouve une enseigne par son nom (et la fait revenir si elle était retirée), sinon la crée. */
export function ensureStore(stores: Store[], name: string) {
  const found = stores.find((s) => plain(s.name) === plain(name));
  if (found) { found.hidden = false; return found.id; }
  const id = uid();
  stores.push({ id, name });
  return id;
}
