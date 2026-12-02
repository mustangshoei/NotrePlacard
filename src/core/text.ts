/* Clés de noms : insensibles aux accents, à la casse et au pluriel. */

/** Minuscules, « œ » → « oe », sans accents, sans espaces aux bords. */
export const plain = (s: unknown) =>
  String(s ?? "").toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Clé de nom : `plain`, puis s/x final retiré des mots de plus de 3 lettres. */
export const nameKey = (s: unknown) =>
  plain(s).split(/\s+/).map((w) => (w.length > 3 ? w.replace(/[sx]$/, "") : w)).join(" ");

export const brandKey = (b: unknown) => plain(b || "");
export const brandName = (b: unknown) => (b ? String(b) : "Marque non précisée");

/** Adresse web saisie → URL http(s) normalisée ; "" si vide ; null si invalide. */
export function safeUrl(v: unknown): string | null {
  let s = String(v || "").trim();
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.href : null;
  } catch {
    return null;
  }
}

/** Identifiant court et unique (horodatage + aléa), comme le prototype. */
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
