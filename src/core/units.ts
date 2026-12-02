/* Unités, familles et paliers : repris tels quels du prototype V2. */

export const UNITS = ["g", "kg", "ml", "L", "unité", "boîte", "paquet"] as const;
export type Unit = (typeof UNITS)[number];
export type Family = "masse" | "volume" | "unité" | "boîte" | "paquet";

export const PLURAL: Partial<Record<Unit, string>> = { "unité": "unités", "boîte": "boîtes", "paquet": "paquets" };
/** Palier par défaut des boutons − / +. */
export const STEP: Record<Unit, number> = { g: 50, kg: 0.25, ml: 100, L: 0.5, "unité": 1, "boîte": 1, "paquet": 1 };
/** Quantité de base proposée quand on envoie au panier. */
export const RESTOCK: Record<Unit, number> = { g: 500, kg: 1, ml: 500, L: 1, "unité": 1, "boîte": 1, "paquet": 1 };
/** Famille de conversion et facteur vers l'unité de base de la famille (g, ml, ou 1). */
export const FAMILY: Record<Unit, [Family, number]> = {
  g: ["masse", 1], kg: ["masse", 1000], ml: ["volume", 1], L: ["volume", 1000],
  "unité": ["unité", 1], "boîte": ["boîte", 1], "paquet": ["paquet", 1],
};
/** Unité d'affichage du prix unitaire par famille (€/kg, €/L, €/unité…). */
export const BASE: Record<Family, [string, number]> = {
  masse: ["kg", 1000], volume: ["L", 1000], "unité": ["unité", 1], "boîte": ["boîte", 1], "paquet": ["paquet", 1],
};

export const isUnit = (u: unknown): u is Unit => typeof u === "string" && (UNITS as readonly string[]).includes(u);
export const familyOfUnit = (u: Unit): Family => FAMILY[u][0];
export const sameFamily = (a: Unit, b: Unit) => FAMILY[a][0] === FAMILY[b][0];
/** Arrondi au millième, comme le prototype (évite 0.30000000000000004). */
export const round = (n: number) => Math.round(n * 1000) / 1000;
/** Convertit une quantité d'une unité vers une autre de la même famille. */
export const convert = (qty: number, from: Unit, to: Unit) => (qty * FAMILY[from][1]) / FAMILY[to][1];
/** Unités proposées pour une famille donnée (sélecteurs de paliers). */
export const unitsOfFamily = (f: Family) => UNITS.filter((u) => FAMILY[u][0] === f);

export interface StepConf { value: number; unit: Unit }
export type StepKey = "stepUp" | "stepDown";
export interface Stepped { unit: Unit; stepUp?: StepConf | null; stepDown?: StepConf | null }

/** Palier d'un bouton : réglage propre à l'article s'il est valide, sinon palier automatique de l'unité. */
export function stepOf(item: Stepped, key: StepKey): StepConf {
  const c = item[key];
  return c && c.value > 0 && isUnit(c.unit) && sameFamily(c.unit, item.unit) ? c : { value: STEP[item.unit], unit: item.unit };
}
/** Palier exprimé dans l'unité de l'article. */
export const stepDelta = (item: Stepped, key: StepKey) => {
  const c = stepOf(item, key);
  return convert(c.value, c.unit, item.unit);
};

/** Lit un nombre saisi à la française (« 1,5 », « 1 000 »). NaN si ce n'est pas un nombre positif ou nul. */
export function parseNum(v: unknown): number {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  return /^(\d+(\.\d*)?|\.\d+)$/.test(s) ? round(Number(s)) : NaN;
}
