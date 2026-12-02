/* Quel dessin pour un article : résolution `artFor` (CLAUDE.md §6). Pur : ne contient pas les SVG. */
import catalogJson from "../../assets/illustrations/catalog.json";
import { nameKey, plain } from "./text";

export interface ArtEntry { key: string; nom: string; rayon: string; mots: string; serie: number }
/** Ordre = priorité de reconnaissance (le plus précis d'abord). */
export const CATALOG: ArtEntry[] = catalogJson as ArtEntry[];
export const ART_INFO: Record<string, ArtEntry> = Object.fromEntries(CATALOG.map((e) => [e.key, e]));
const ART_WORDS: [RegExp, string][] = CATALOG.filter((e) => e.mots).map((e) => [new RegExp(e.mots), e.key]);
/** Dessin par défaut du rayon. */
export const CAT_ART: Record<string, string> = {
  "Boissons": "bouteille", "Maison": "vaisselle", "Hygiène": "bouteille", "Épicerie salée": "conserve", "Sucré": "sachet",
};
export const FALLBACK_ART = "panier";

export const isPhoto = (p: unknown): p is string =>
  typeof p === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p);

export interface ArtItem { name?: string; category?: string; photo?: string; art?: string; noMemo?: boolean }
export type ArtHow = "photo" | "choisi" | "memo" | "mot" | "defaut";

/**
 * photo → choix manuel → mémoire par nameKey → mot-clé du catalogue → défaut du rayon → « panier ».
 * `known` dit si un dessin existe (catalogue embarqué + dessins importés plus tard).
 */
export function artFor(item: ArtItem, artPrefs: Record<string, string> = {}, known: (k: string) => boolean = (k) => k in ART_INFO): { key: string; how: ArtHow } {
  if (isPhoto(item.photo)) return { key: "", how: "photo" };
  if (item.art && known(item.art)) return { key: item.art, how: "choisi" };
  const memo = item.noMemo ? "" : artPrefs[nameKey(item.name || "")];
  if (memo && known(memo)) return { key: memo, how: "memo" };
  const name = plain(item.name || "");
  const hit = ART_WORDS.find(([re]) => re.test(name));
  if (hit) return { key: hit[1], how: "mot" };
  return { key: CAT_ART[item.category || ""] || FALLBACK_ART, how: "defaut" };
}

/** Dessins à proposer dans le sélecteur : recherche, puis l'actuel en tête, puis ceux du rayon, puis l'ordre du catalogue. */
export function artChoices(q: string, current: string, category: string) {
  const query = plain(q);
  return CATALOG
    .filter((e) => !query || plain(`${e.nom} ${e.key} ${e.mots.replace(/[\\|?()]/g, " ")}`).includes(query))
    .map((e, n) => ({ e, n }))
    .sort((a, b) => Number(b.e.key === current) - Number(a.e.key === current) ||
      (a.e.rayon === category ? 0 : 1) - (b.e.rayon === category ? 0 : 1) || a.n - b.n)
    .map((x) => x.e);
}
