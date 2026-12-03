/* Règles du placard et du panier (CLAUDE.md §5). */
import type { CartItem, Db, ProfileId, Stamp, StockItem } from "./model";
import { stamp } from "./model";
import { brandKey, nameKey, plain, uid } from "./text";
import { FAMILY, RESTOCK, convert, parseNum, round, stepDelta, type Unit } from "./units";
import { removeRecords } from "./merge";

/** Un seuil est-il réglé ? Vide (null) : jamais d'alerte, même à zéro. */
export const hasThreshold = (t: unknown): t is number => t !== null && t !== undefined && t !== "" && Number.isFinite(t);
/** Stock bas : seuil réglé, et épuisé ou seuil atteint. Seuil vide : jamais d'alerte ; seuil 0 : alerte à zéro. */
export const isLow = (i: { qty: number; threshold?: number | null }) =>
  hasThreshold(i.threshold) && (i.qty <= 0 || (i.threshold > 0 && i.qty <= i.threshold));

/** Seuil saisi dans le formulaire : vide → null (pas d'alerte), sinon le nombre (NaN si invalide). */
export const parseThreshold = (raw: unknown) => (String(raw ?? "").trim() === "" ? null : parseNum(raw));

interface Line { name: string; unit: Unit; strict?: boolean; brand?: string }
/** Même ligne de stock : même nom, même famille d'unité, et même marque seulement si elle est gardée à part. */
export const sameLine = (a: Line, b: Line) =>
  nameKey(a.name) === nameKey(b.name) && FAMILY[a.unit][0] === FAMILY[b.unit][0] &&
  !!a.strict === !!b.strict && (!a.strict || brandKey(a.brand) === brandKey(b.brand));

/** L'article est-il déjà au panier (non coché) ? */
export const findInCart = (cart: CartItem[], i: { name: string; strict?: boolean; brand?: string }) =>
  cart.find((c) => !c.checked && nameKey(c.name) === nameKey(i.name) &&
    (!(i.strict || c.strict) || (!!i.strict === !!c.strict && plain(i.brand || "") === plain(c.brand || ""))));

/** Quantité proposée à l'envoi au panier : de quoi repasser nettement au-dessus du seuil. */
export function suggestedQty(s: { qty: number; threshold?: number | null; unit: Unit }) {
  const base = RESTOCK[s.unit], threshold = hasThreshold(s.threshold) ? s.threshold : 0;
  return round(Math.max(base, Math.ceil(Math.max(0, threshold * 2 - s.qty) / base) * base));
}

/** Nouvelle ligne de panier pour un article du placard. */
export const cartEntryFor = (s: StockItem, by: ProfileId): CartItem => ({
  id: uid(), name: s.name, category: s.category, ...(s.subcategory ? { subcategory: s.subcategory } : {}), qty: suggestedQty(s), unit: s.unit,
  brand: s.strict ? s.brand : "", strict: !!s.strict, storeId: "", checked: false, last: stamp(by, "ajouté"),
});

/** Boutons + / − (jamais de quantité négative). */
export function increment(s: StockItem, by: ProfileId) {
  s.qty = round(s.qty + stepDelta(s, "stepUp"));
  s.last = stamp(by, "ajouté");
}
export function decrement(s: StockItem, by: ProfileId) {
  s.qty = round(Math.max(0, s.qty - stepDelta(s, "stepDown")));
  s.last = stamp(by, "modifié");
}

type Addable = Pick<StockItem, "qty" | "unit" | "brand" | "note" | "photo" | "threshold">;
/** Ajoute une quantité à une ligne existante (regroupement à la saisie). Renvoie le nouveau total. */
export function addToLine(line: StockItem, data: Addable, last: Stamp) {
  line.qty = round(line.qty + convert(data.qty, data.unit, line.unit));
  if (!line.strict && brandKey(line.brand) !== brandKey(data.brand)) line.brand = "";
  if (!line.note && data.note) line.note = data.note;
  if (!line.photo && data.photo) line.photo = data.photo;
  /* seuil : on prend celui de la saisie si la ligne n'en a pas, ou n'a que 0 */
  if (hasThreshold(data.threshold) && (!hasThreshold(line.threshold) || (!line.threshold && data.threshold > 0))) line.threshold = data.threshold;
  line.last = last;
  return line.qty;
}

/**
 * Range les articles cochés du panier dans le placard : même ligne (sameLine)
 * → on additionne (de préférence dans la même unité, sinon en convertissant) ;
 * sinon on crée l'article, sans seuil (pas d'alerte tant qu'on n'en règle pas).
 * La sous-catégorie du panier est conservée (et donnée à une ligne existante qui n'en a pas).
 * Une marque différente efface la marque de la ligne.
 */
export function putAway(db: Db, by: ProfileId, at = Date.now()) {
  const bought = db.cart.filter((c) => c.checked);
  let added = 0, created = 0;
  for (const c of bought) {
    const matches = db.stock.filter((s) => sameLine(s, c));
    const target = matches.find((s) => s.unit === c.unit) || matches[0];
    if (target) {
      target.qty = round(target.qty + convert(c.qty, c.unit, target.unit));
      if (!target.strict && target.brand && brandKey(target.brand) !== brandKey(c.brand)) target.brand = "";
      if (!target.subcategory && c.subcategory && target.category === c.category) target.subcategory = c.subcategory;
      target.last = stamp(by, "ajouté", at);
      added++;
    } else {
      db.stock.push({
        id: uid(), name: c.name, category: c.category, ...(c.subcategory ? { subcategory: c.subcategory } : {}), qty: c.qty, unit: c.unit, threshold: null, note: "",
        brand: c.strict ? c.brand : "", strict: !!c.strict, last: stamp(by, "ajouté", at),
      });
      created++;
    }
  }
  removeRecords(db, "cart", bought.map((c) => c.id), at);
  return { added, created };
}
