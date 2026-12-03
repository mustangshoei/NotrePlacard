/* Quel dessin pour un article : résolution `artFor` (CLAUDE.md §6). Pur : ne contient pas les SVG. */
import catalogJson from "../../assets/illustrations/catalog.json";
import variantsJson from "../../assets/illustrations/variantes.json";
import { nameKey, plain } from "./text";

export interface ArtEntry { key: string; nom: string; rayon: string; mots: string; serie: number; sousRayon?: string }
/** Ordre = priorité de reconnaissance (le plus précis d'abord). */
export const CATALOG: ArtEntry[] = catalogJson as ArtEntry[];

/*
 * Dessins paramétrés : un seul SVG, des couleurs remplacées au rendu (yaourt par parfum, pot de chocolat).
 * Clé d'une variante : « base~id » (ex. potyaourt~fraise). La variante par défaut garde la clé de base.
 */
interface VariantDef { id: string; nom: string; mots: string; [role: string]: string }
interface VariantSet { defaut: string; couleurs: Record<string, string[]>; variantes: VariantDef[] }
export const VARIANTS: Record<string, VariantSet> = variantsJson as unknown as Record<string, VariantSet>;
const SEP = "~";

/** Base et variante d'une clé de dessin. */
export function splitArtKey(key: string): { base: string; variant: string } {
  const i = key.indexOf(SEP);
  return i < 0 ? { base: key, variant: "" } : { base: key.slice(0, i), variant: key.slice(i + 1) };
}
const variantKey = (base: string, id: string) => (VARIANTS[base]?.defaut === id ? base : base + SEP + id);

/** Remplacements de couleurs (ancienne → nouvelle) pour dessiner une clé ; null si la variante n'existe pas. */
export function artColors(key: string): Record<string, string> | null {
  const { base, variant } = splitArtKey(key);
  if (!variant) return {};
  const set = VARIANTS[base], v = set?.variantes.find((x) => x.id === variant);
  if (!v || variant === set.defaut) return null;
  const map: Record<string, string> = {};
  for (const [role, olds] of Object.entries(set.couleurs)) for (const old of olds) if (v[role]) map[old] = v[role];
  return map;
}

/** Toutes les entrées proposables : le catalogue, variantes dépliées juste après leur dessin. */
export const ALL_ART: ArtEntry[] = CATALOG.flatMap((e) => {
  const set = VARIANTS[e.key];
  if (!set) return [e];
  return set.variantes.map((v) => ({ ...e, key: variantKey(e.key, v.id), nom: v.nom, mots: [e.mots, v.mots].filter(Boolean).join("|") }));
});
export const ART_INFO: Record<string, ArtEntry> = Object.fromEntries(ALL_ART.map((e) => [e.key, e]));

const ART_WORDS: [RegExp, string][] = CATALOG.filter((e) => e.mots).map((e) => [new RegExp(e.mots), e.key]);
const VARIANT_WORDS: Record<string, [RegExp, string][]> = Object.fromEntries(Object.entries(VARIANTS).map(([base, set]) =>
  [base, set.variantes.filter((v) => v.mots).map((v) => [new RegExp(v.mots), variantKey(base, v.id)] as [RegExp, string])]));

/** Dessin par défaut du rayon. */
export const CAT_ART: Record<string, string> = {
  "Boissons": "bouteille", "Maison": "vaisselle", "Hygiène": "bouteille", "Épicerie salée": "conserve", "Sucré": "sachet",
};
export const FALLBACK_ART = "panier";

export const isPhoto = (p: unknown): p is string =>
  typeof p === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p);

export interface ArtItem { name?: string; category?: string; photo?: string; art?: string; noMemo?: boolean }
export type ArtHow = "photo" | "choisi" | "memo" | "mot" | "defaut";

/** Un dessin existe-t-il pour cette clé (variantes comprises) ? */
export function artKnown(k: string, known: (k: string) => boolean = (x) => x in ART_INFO) {
  if (!k) return false;
  const { base, variant } = splitArtKey(k);
  return variant ? known(base) && artColors(k) !== null : known(k);
}

/** Entrée du catalogue reconnue par mot-clé dans un nom (la plus précise d'abord). */
export function matchEntry(name: string): ArtEntry | undefined {
  const p = plain(name);
  const hit = ART_WORDS.find(([re]) => re.test(p));
  return hit ? ART_INFO[hit[1]] : undefined;
}

/**
 * photo → choix manuel → mémoire par nameKey → mot-clé du catalogue → défaut du rayon → « panier ».
 * Pour un dessin à variantes, le mot-clé choisit aussi la variante (« yaourt pistache »), sinon celle par défaut.
 * `known` dit si un dessin existe (catalogue embarqué + dessins importés plus tard).
 */
export function artFor(item: ArtItem, artPrefs: Record<string, string> = {}, known: (k: string) => boolean = (k) => k in ART_INFO): { key: string; how: ArtHow } {
  if (isPhoto(item.photo)) return { key: "", how: "photo" };
  const ok = (k: string) => artKnown(k, known);
  if (item.art && ok(item.art)) return { key: item.art, how: "choisi" };
  const memo = item.noMemo ? "" : artPrefs[nameKey(item.name || "")];
  if (memo && ok(memo)) return { key: memo, how: "memo" };
  const name = plain(item.name || "");
  const hit = ART_WORDS.find(([re]) => re.test(name));
  if (hit) {
    const v = (VARIANT_WORDS[hit[1]] || []).find(([re]) => re.test(name));
    return { key: v ? v[1] : hit[1], how: "mot" };
  }
  return { key: CAT_ART[item.category || ""] || FALLBACK_ART, how: "defaut" };
}

/** Dessins à proposer dans le sélecteur : recherche, puis l'actuel en tête, puis ceux du rayon, puis l'ordre du catalogue. */
export function artChoices(q: string, current: string, category: string) {
  const query = plain(q);
  return ALL_ART
    .filter((e) => !query || plain(`${e.nom} ${e.key} ${e.mots.replace(/\\b|\\w|[\\|?()*.]/g, " ")}`).includes(query))
    .map((e, n) => ({ e, n }))
    .sort((a, b) => Number(b.e.key === current) - Number(a.e.key === current) ||
      (a.e.rayon === category ? 0 : 1) - (b.e.rayon === category ? 0 : 1) || a.n - b.n)
    .map((x) => x.e);
}

/** Rayon et sous-rayon suggérés pour un nom (suggestion à la saisie, l'utilisateur garde la main). */
export function suggestPlace(name: string): { category: string; subcategory: string } | null {
  const e = matchEntry(name);
  return e ? { category: e.rayon, subcategory: e.sousRayon || "" } : null;
}
