/*
 * Synchro avec le Drive, stratégie B (docs/spike-drive.md) : deux fichiers fixes.
 *   carnet.json : tout le carnet, sans les photos ni le profil de l'appareil.
 *   photos.json : { version, photos: { idArticle: dataURL } }.
 * Pur : le transport est derrière l'interface Remote (Drive en vrai, mémoire dans les tests).
 */
import { mergeDb, type Lost } from "./merge";
import { normalize, type Db } from "./model";

export type FileKey = "carnet" | "photos";

export class ConflictError extends Error {
  constructor() { super("Le fichier a changé entre-temps (412)"); }
}

export interface Remote {
  /** Étiquette de version actuelle du fichier (lecture légère, sans contenu). */
  etag(file: FileKey): Promise<string>;
  read(file: FileKey): Promise<{ etag: string; text: string }>;
  /** Écrit seulement si le fichier est encore à la version `ifMatch` ; sinon ConflictError. Renvoie la nouvelle étiquette. */
  write(file: FileKey, text: string, ifMatch: string | undefined): Promise<string>;
}

export interface SyncState {
  carnetEtag?: string;
  photosEtag?: string;
  /** Contenu de carnet.json tel qu'on le sait sur le Drive. */
  carnetText?: string;
  photosText?: string;
  /** Fin de la dernière synchro réussie (ms). */
  lastSyncAt?: number;
}

export interface SyncResult {
  db: Db;
  state: SyncState;
  /** Le carnet local a été modifié par ce qui venait du Drive. */
  pulled: boolean;
  /** Le Drive a été mis à jour. */
  pushed: boolean;
  /** Mes modifications écrasées par une version plus récente de l'autre. */
  lost: Lost[];
}

/* ---------- format des fichiers (déterministe : même carnet → même texte) ---------- */

export function toFiles(db: Db): Record<FileKey, string> {
  const photos: Record<string, string> = {};
  const stock = db.stock.map(({ photo, ...rest }) => {
    if (photo) photos[rest.id] = photo;
    return rest;
  });
  /* ordre des champs fixe et champs vides omis : deux appareils produisent le même texte pour le même carnet */
  const nonEmpty = (o: object | undefined) => (o && Object.keys(o).length ? o : undefined);
  const carnet = {
    version: db.version, profiles: db.profiles, profilesAt: db.profilesAt,
    stores: db.stores, subcategories: db.subcategories, prices: db.prices, stock, cart: db.cart, lists: db.lists, wishes: db.wishes,
    artPrefs: db.artPrefs, artPrefsAt: nonEmpty(db.artPrefsAt), deleted: nonEmpty(db.deleted),
  } as Record<string, unknown>;
  /* champs inconnus (ajoutés par une version plus récente de l'appli) : conservés, jamais effacés */
  const known = new Set([...Object.keys(carnet), "activeProfile", "updatedAt"]);
  for (const k of Object.keys(db).filter((k) => !known.has(k)).sort()) carnet[k] = (db as unknown as Record<string, unknown>)[k];
  const sorted = Object.fromEntries(Object.keys(photos).sort().map((k) => [k, photos[k]]));
  return { carnet: JSON.stringify(carnet), photos: JSON.stringify({ version: 1, photos: sorted }) };
}

export function fromFiles(carnetText: string, photosText: string | undefined): Db | null {
  let raw: unknown, pics: Record<string, string> = {};
  try { raw = JSON.parse(carnetText); } catch { return null; }
  try { pics = (JSON.parse(photosText || "{}") as { photos?: Record<string, string> }).photos || {}; } catch { /* photos illisibles : on garde le carnet */ }
  const db = normalize(raw);
  if (!db) return null;
  db.updatedAt = 0;
  for (const item of db.stock) if (typeof pics[item.id] === "string") item.photo = pics[item.id];
  return db;
}

/** Fichiers d'un carnet tout neuf (création). */
export const emptyPhotos = () => JSON.stringify({ version: 1, photos: {} });

/* ---------- un cycle de synchro ---------- */

const pause = (ms: number) => new Promise<void>((r) => setTimeout(() => r(), ms));

/**
 * Relit le Drive si besoin, fusionne enregistrement par enregistrement, puis écrit
 * ce qui a changé, avec écriture conditionnelle. En cas de conflit (412) : on relit,
 * on refusionne et on réessaie (au plus `tries` fois, avec un recul croissant).
 */
export async function syncOnce(local: Db, remote: Remote, state: SyncState, opts: { now?: () => number; tries?: number; backoff?: number } = {}): Promise<SyncResult> {
  const now = opts.now ?? Date.now, tries = opts.tries ?? 4, backoff = opts.backoff ?? 400;
  const st: SyncState = { ...state };
  const startJson = JSON.stringify(toFiles(local));
  let db = local, lost: Lost[] = [];

  for (let attempt = 0; ; attempt++) {
    const etag = await remote.etag("carnet");
    if (etag !== st.carnetEtag || st.carnetText === undefined) {
      const c = await remote.read("carnet");
      const pe = await remote.etag("photos");
      if (pe !== st.photosEtag || st.photosText === undefined) {
        const p = await remote.read("photos");
        st.photosEtag = p.etag; st.photosText = p.text;
      }
      const theirs = fromFiles(c.text, st.photosText);
      if (!theirs) throw new Error("carnet.json est illisible sur le Drive.");
      const merged = mergeDb(db, theirs, { now: now(), since: st.lastSyncAt ?? 0 });
      db = merged.db; lost = lost.concat(merged.lost);
      st.carnetEtag = c.etag; st.carnetText = c.text;
    }

    const files = toFiles(db);
    let pushed = false;
    try {
      if (files.photos !== st.photosText) {
        st.photosEtag = await remote.write("photos", files.photos, st.photosEtag);
        st.photosText = files.photos; pushed = true;
      }
      if (files.carnet !== st.carnetText) {
        st.carnetEtag = await remote.write("carnet", files.carnet, st.carnetEtag);
        st.carnetText = files.carnet; pushed = true;
      }
    } catch (e) {
      if (e instanceof ConflictError && attempt + 1 < tries) {
        /* l'autre a écrit entre-temps : on oublie ce qu'on croyait savoir du Drive et on recommence */
        st.carnetEtag = undefined; st.photosEtag = undefined;
        await pause(backoff * 2 ** attempt);
        continue;
      }
      throw e;
    }
    st.lastSyncAt = now();
    return { db, state: st, pulled: JSON.stringify(toFiles(db)) !== startJson, pushed, lost };
  }
}
