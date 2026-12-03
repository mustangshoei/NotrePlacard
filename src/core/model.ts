/* Modèle de données v1 (CLAUDE.md §4), plus trois champs facultatifs pour la synchro. */
import { plain } from "./text";
import { isUnit, type StepConf, type Unit } from "./units";

export type ProfileId = "lui" | "elle";
export interface Stamp { by: ProfileId; verb: string; at: number }

export interface StockItem {
  id: string; name: string; category: string; qty: number; unit: Unit;
  /** Seuil d'alerte ; null = pas de seuil (jamais d'alerte, même à 0). */
  threshold: number | null; note: string;
  photo?: string; brand?: string; strict?: boolean;
  stepUp?: StepConf | null; stepDown?: StepConf | null;
  art?: string; noMemo?: boolean;
  /** Sous-catégorie (id dans db.subcategories), facultative. */
  subcategory?: string;
  last: Stamp;
}
export interface CartItem {
  id: string; name: string; category: string; qty: number; unit: Unit; checked: boolean;
  storeId?: string; brand?: string; strict?: boolean; subcategory?: string; last: Stamp;
}
export interface Wish {
  id: string; title: string; listId: string; price: number | null; url: string; note: string;
  fav: boolean; done: boolean; last: Stamp;
}
export interface List { id: string; name: string; last?: Stamp }
/** Sous-catégorie d'une catégorie. « Supprimer » = archiver (hidden), comme les enseignes. */
export interface Subcategory { id: string; category: string; name: string; hidden?: boolean; last?: Stamp }
export interface Store { id: string; name: string; hidden?: boolean; last?: Stamp }
export interface PriceRecord {
  id: string; name: string; brand: string; storeId: string; price: number; qty: number; unit: Unit;
  date: string; demo?: boolean; last: Stamp;
}

export interface Db {
  version: 1;
  updatedAt: number;
  /** Profil de CET appareil : réglage local, jamais fusionné. */
  activeProfile: ProfileId;
  profiles: Record<ProfileId, string>;
  stores: Store[];
  /** Sous-catégories, partagées et synchronisées. */
  subcategories: Subcategory[];
  prices: PriceRecord[];
  stock: StockItem[];
  cart: CartItem[];
  lists: List[];
  wishes: Wish[];
  /** Dessin mémorisé par nameKey. */
  artPrefs: Record<string, string>;
  /* --- synchro (facultatifs : un carnet ancien se charge sans) --- */
  /** Tombstones : "collection:id" → date de suppression (ms). */
  deleted?: Record<string, number>;
  /** Date de dernière modification de chaque entrée d'artPrefs (y compris effacée). */
  artPrefsAt?: Record<string, number>;
  /** Date de dernière modification des prénoms. */
  profilesAt?: number;
}

export const COLLECTIONS = ["stock", "cart", "lists", "wishes", "stores", "prices", "subcategories"] as const;
export type Collection = (typeof COLLECTIONS)[number];
/** Clés photographiées par l'annulation (undo). */
export const UNDO_KEYS = ["stock", "cart", "lists", "wishes", "stores", "prices", "subcategories", "artPrefs", "deleted", "artPrefsAt"] as const;

export const CATEGORIES = ["Épicerie salée", "Sucré", "Frais", "Fruits & légumes", "Surgelés", "Boissons", "Maison", "Hygiène", "Divers"];

/** Liste de départ (proposition à faire valider) ; Boissons, Fruits & légumes, Maison, Hygiène, Divers : aucune. */
export const DEFAULT_SUBCATEGORIES: Record<string, string[]> = {
  "Frais": ["Viandes & poissons", "Charcuterie", "Laitiers & yaourts", "Fromages", "Desserts frais", "Œufs", "Traiteur"],
  "Épicerie salée": ["Pâtes", "Riz & féculents", "Conserves", "Sauces & condiments", "Apéro"],
  "Sucré": ["Petit-déjeuner", "Biscuits & gâteaux", "Chocolat & confiseries"],
  "Surgelés": ["Viandes & poissons", "Légumes & frites", "Plats", "Desserts glacés"],
};

export const slug = (s: string) => plain(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/**
 * Sous-catégories de départ, avec des identifiants FIXES (« sc-frais-fromages ») et une date 0 :
 * deux appareils qui les créent chacun de leur côté produisent exactement les mêmes, sans doublon à la synchro.
 */
export function defaultSubcategories(): Subcategory[] {
  return Object.entries(DEFAULT_SUBCATEGORIES).flatMap(([category, names]) =>
    names.map((name) => ({ id: `sc-${slug(category)}-${slug(name)}`, category, name, last: { by: "lui" as ProfileId, verb: "ajouté", at: 0 } })));
}

export const stamp = (by: ProfileId, verb: string, at = Date.now()): Stamp => ({ by, verb, at });
/** Date de dernière modification d'un enregistrement (0 si inconnue). */
export const touchedAt = (r: { last?: { at: number } }) => (r.last && Number.isFinite(r.last.at) ? r.last.at : 0);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Valide et migre un carnet lu (stockage local ou Drive).
 * Renvoie null s'il est illisible. `fillPrices` fournit enseignes et prix
 * pour un carnet d'avant le comparateur (le prototype y mettait les exemples).
 */
export function normalize(d: unknown, fillPrices: () => Pick<Db, "stores" | "prices"> = () => ({ stores: [], prices: [] })): Db | null {
  if (!isObj(d) || d.version !== 1 || !isObj(d.profiles)) return null;
  if (!["stock", "cart", "lists", "wishes"].every((k) => Array.isArray(d[k]))) return null;
  const db = d as unknown as Db;
  if (!Array.isArray(db.stores) || !Array.isArray(db.prices)) Object.assign(db, fillPrices());
  if (!isObj(db.artPrefs)) db.artPrefs = {};
  /* carnet d'avant les sous-catégories : la liste de départ (ids fixes, identiques sur les deux appareils) */
  if (!Array.isArray(db.subcategories)) db.subcategories = defaultSubcategories();
  if (db.activeProfile !== "lui" && db.activeProfile !== "elle") db.activeProfile = "lui";
  db.profiles = { lui: String(db.profiles.lui || "Lui"), elle: String(db.profiles.elle || "Elle") };
  /* une unité inconnue ferait planter les conversions : on la ramène à « unité » */
  for (const k of ["stock", "cart", "prices"] as const) for (const r of db[k]) if (!isUnit(r.unit)) r.unit = "unité";
  return db;
}
