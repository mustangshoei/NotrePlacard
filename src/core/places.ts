/* Rangement en catégories et sous-catégories : sections du placard, rayons du panier. Pur, sans DOM. */
import { suggestPlace } from "./art";
import { CATEGORIES, slug, stamp, type Db, type ProfileId, type Subcategory } from "./model";
import { plain } from "./text";

/** Sous-catégories proposées pour une catégorie (les archivées sont masquées). */
export const activeSubs = (subs: Subcategory[] = [], category: string) => subs.filter((s) => s.category === category && !s.hidden);

/** Sous-catégorie d'une catégorie par son nom (insensible aux accents et à la casse), archivées comprises. */
export const findSub = (subs: Subcategory[] = [], category: string, name: string) =>
  subs.find((s) => s.category === category && plain(s.name) === plain(name));

/** Sous-catégorie valable pour un article : elle existe et appartient bien à sa catégorie. */
export const subOf = (subs: Subcategory[] = [], item: { category: string; subcategory?: string }) =>
  item.subcategory ? subs.find((s) => s.id === item.subcategory && s.category === item.category) : undefined;

/** Ajoute une sous-catégorie, ou fait revenir une archivée du même nom. Renvoie son id. */
export function ensureSub(db: Db, category: string, name: string, by: ProfileId, at = Date.now()) {
  const old = findSub(db.subcategories, category, name);
  if (old) {
    if (old.hidden) { old.hidden = false; old.last = stamp(by, "modifié", at); }
    return old.id;
  }
  const id = `sc-${slug(category)}-${slug(name)}-${at.toString(36)}`;
  db.subcategories.push({ id, category, name, last: stamp(by, "ajouté", at) });
  return id;
}

export interface Section<T> {
  category: string;
  /** Articles sans sous-catégorie : en premier, sous l'intitulé de la catégorie. */
  loose: T[];
  subs: { sub: Subcategory; items: T[] }[];
  count: number;
}

/**
 * Regroupe des articles par catégorie (ordre de CATEGORIES, puis les catégories inconnues),
 * puis par sous-catégorie (ordre de la liste). Les catégories vides n'apparaissent pas.
 * L'ordre des articles donnés est conservé dans chaque groupe.
 */
export function groupByPlace<T extends { category: string; subcategory?: string }>(items: T[], subs: Subcategory[] = []): Section<T>[] {
  const cats = [...CATEGORIES, ...new Set(items.map((i) => i.category).filter((c) => !CATEGORIES.includes(c)))];
  return cats.map((category) => {
    const mine = items.filter((i) => i.category === category);
    const loose = mine.filter((i) => !subOf(subs, i));
    const groups = subs.filter((s) => s.category === category)
      .map((sub) => ({ sub, items: mine.filter((i) => i.subcategory === sub.id) }))
      .filter((g) => g.items.length);
    return { category, loose, subs: groups, count: mine.length };
  }).filter((s) => s.count);
}

/** Sous-catégorie suggérée pour un nom, dans une catégorie donnée (id), d'après le catalogue des dessins. */
export function suggestSub(subs: Subcategory[] = [], name: string, category: string) {
  const s = suggestPlace(name);
  if (!s || !s.subcategory || s.category !== category) return undefined;
  const sub = findSub(subs, category, s.subcategory);
  return sub && !sub.hidden ? sub : undefined;
}

/**
 * « Ranger automatiquement » : donne une sous-catégorie aux articles du placard et du panier qui n'en ont pas,
 * quand le catalogue en suggère une de leur catégorie. Ne touche à rien d'autre. Renvoie le nombre d'articles rangés.
 */
export function autoFile(db: Db, by: ProfileId, at = Date.now()) {
  let n = 0;
  for (const coll of ["stock", "cart"] as const) {
    for (const item of db[coll]) {
      if (subOf(db.subcategories, item)) continue;
      const sub = suggestSub(db.subcategories, item.name, item.category);
      if (!sub) continue;
      item.subcategory = sub.id;
      item.last = stamp(by, "modifié", at);
      n++;
    }
  }
  return n;
}
