/*
 * Fusion de deux versions du carnet (synchro Drive, stratégie B).
 *
 * - Par enregistrement (id stable) : la version modifiée le plus récemment gagne (`last.at`).
 * - Suppression = tombstone `deleted["collection:id"] = date`. Un enregistrement modifié
 *   APRÈS sa suppression revient (on ne fait jamais disparaître une modification de l'autre).
 * - Tombstones purgées après TOMB_DAYS jours.
 * - artPrefs : par clé, la plus récente (artPrefsAt). Prénoms : le plus récent (profilesAt).
 * - activeProfile : réglage de l'appareil, jamais pris chez l'autre.
 * - Symétrique pour le contenu : fusionner (A, B) ou (B, A) donne les mêmes enregistrements.
 */
import { COLLECTIONS, touchedAt, type Collection, type Db } from "./model";

export const TOMB_DAYS = 30;
const DAY = 86_400_000;
const tombKey = (c: Collection, id: string) => `${c}:${id}`;

type Rec = { id: string; last?: { at: number } };

/** Supprime des enregistrements en laissant une tombstone (jamais d'effacement « sec »). */
export function removeRecords(db: Db, coll: Collection, ids: string[], at = Date.now()) {
  if (!ids.length) return;
  const gone = new Set(ids);
  (db as any)[coll] = (db[coll] as Rec[]).filter((r) => !gone.has(r.id));
  const deleted = (db.deleted ??= {});
  for (const id of gone) deleted[tombKey(coll, id)] = Math.max(at, deleted[tombKey(coll, id)] || 0);
}

/** Mémorise (ou oublie, si art est vide) le dessin choisi pour un nom. */
export function setArtPref(db: Db, key: string, art: string, at = Date.now()) {
  if (art) db.artPrefs[key] = art;
  else delete db.artPrefs[key];
  (db.artPrefsAt ??= {})[key] = at;
}

/** Renomme les profils en datant le changement. */
export function setProfiles(db: Db, profiles: Db["profiles"], at = Date.now()) {
  db.profiles = profiles;
  db.profilesAt = at;
}

/* départage déterministe des égalités, pour que les deux appareils convergent */
const tieBreak = <T>(a: T, b: T) => (JSON.stringify(a) >= JSON.stringify(b) ? a : b);
const newer = <T extends Rec>(a: T, b: T) =>
  touchedAt(a) > touchedAt(b) ? a : touchedAt(b) > touchedAt(a) ? b : tieBreak(a, b);

export interface Lost { coll: Collection; mine: Rec; kept: Rec }
export interface MergeResult {
  db: Db;
  /** Mes modifications faites depuis `since` et écrasées par une version plus récente de l'autre (pour pouvoir les proposer en annulation). */
  lost: Lost[];
}

export function mergeDb(local: Db, remote: Db, opts: { now?: number; since?: number } = {}): MergeResult {
  const now = opts.now ?? Date.now(), since = opts.since ?? Infinity;
  const lost: Lost[] = [];

  /* tombstones : union, la plus récente ; purge des trop vieilles */
  const deleted: Record<string, number> = {};
  for (const src of [local.deleted, remote.deleted]) {
    for (const [k, at] of Object.entries(src || {})) if (at > (deleted[k] || 0)) deleted[k] = at;
  }
  for (const [k, at] of Object.entries(deleted)) if (at < now - TOMB_DAYS * DAY) delete deleted[k];

  const out = { ...local, deleted } as Db;
  for (const coll of COLLECTIONS) {
    const mine = (local[coll] || []) as Rec[], theirs = (remote[coll] || []) as Rec[];
    const theirById = new Map(theirs.map((r) => [r.id, r]));
    const mineIds = new Set(mine.map((r) => r.id));
    /* ordre : le mien, puis les nouveautés de l'autre insérées à leur place relative */
    const merged: Rec[] = mine.map((r) => {
      const t = theirById.get(r.id);
      if (!t) return r;
      const keep = newer(r, t);
      if (keep === t && JSON.stringify(r) !== JSON.stringify(t) && touchedAt(r) > since) lost.push({ coll, mine: r, kept: t });
      return keep;
    });
    theirs.forEach((r, i) => {
      if (mineIds.has(r.id)) return;
      const prev = theirs[i - 1];
      const at = prev ? merged.findIndex((x) => x.id === prev.id) : -1;
      merged.splice(at + 1, 0, r);
    });
    (out as any)[coll] = merged.filter((r) => {
      const tomb = deleted[tombKey(coll, r.id)];
      return !tomb || touchedAt(r) > tomb;
    });
  }

  /* dessins mémorisés, clé par clé */
  const prefs: Record<string, string> = {}, prefsAt: Record<string, number> = {};
  const keys = new Set([local, remote].flatMap((d) => [...Object.keys(d.artPrefs || {}), ...Object.keys(d.artPrefsAt || {})]));
  for (const k of keys) {
    const side = (d: Db) => ({ at: d.artPrefsAt?.[k] ?? (k in (d.artPrefs || {}) ? 0 : -1), art: d.artPrefs?.[k] || "" });
    const a = side(local), b = side(remote);
    const win = a.at > b.at ? a : b.at > a.at ? b : tieBreak(a, b);
    if (win.art) prefs[k] = win.art;
    if (win.at > 0) prefsAt[k] = win.at;
  }
  out.artPrefs = prefs;
  out.artPrefsAt = prefsAt;

  /* prénoms */
  const la = local.profilesAt || 0, ra = remote.profilesAt || 0;
  out.profiles = la > ra ? local.profiles : ra > la ? remote.profiles : tieBreak(local.profiles, remote.profiles);
  out.profilesAt = Math.max(la, ra) || undefined;

  out.activeProfile = local.activeProfile;
  out.updatedAt = Math.max(local.updatedAt || 0, remote.updatedAt || 0);
  out.version = 1;
  if (!out.profilesAt) delete out.profilesAt;
  return { db: out, lost };
}
