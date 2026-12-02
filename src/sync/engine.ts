/*
 * Moteur de synchro (côté navigateur) : quand synchroniser, avec quel jeton, et quoi afficher.
 * La logique de fusion et d'écriture conditionnelle est dans le cœur (src/core/sync.ts).
 *
 * - Après chaque modification locale (petit délai pour grouper), toutes les 20 s quand l'appli
 *   est visible, au retour au premier plan et au retour du réseau.
 * - Sans jeton valide : état « Reconnexion nécessaire » ; le prochain geste ouvre la fenêtre Google.
 * - Hors ligne : rien n'est perdu, tout part au retour du réseau.
 */
import { emptyDb, emptyPhotos, mergeDb, syncOnce, today, toFiles, type Db, type Lost, type ProfileId, type SyncState } from "../core";
import { AccessError, AuthError, OfflineError, createFile, createFolder, driveRemote, getEtag, listMine, shareWith, trash, whoAmI, type CarnetIds } from "../drive/api";
import { forgetToken, googleConfigured, googleReady, hasToken, loadGoogle, pickFiles, requestToken } from "../drive/google";
import { LocalStore } from "../storage/local";

export type Mode = "drive" | "demo" | null;
export type State = "demo" | "auth" | "syncing" | "ok" | "offline" | "lost" | "error";

interface Settings {
  mode: Mode;
  ids?: CarnetIds;
  sync?: SyncState;
  account?: string;
  /** Jour (AAAA-MM-JJ) du dernier instantané dans historique/. */
  lastBackup?: string;
}

export interface Hooks {
  getDb(): Db;
  /** Remplace le carnet affiché par la version synchronisée (sans relancer de synchro). */
  applyDb(db: Db): void;
  /** Mes modifications écrasées par une version plus récente de l'autre. */
  onLost(lost: Lost[]): void;
  /** Changement d'état (pour l'indicateur). */
  onStatus(): void;
}

const POLL = 20_000, DEBOUNCE = 1_200, KEEP_BACKUPS = 30;
const INVITE = "rejoindre";

let settings: Settings = { mode: null };
let hooks: Hooks;
let state: State = "demo", message = "";
let running = false, again = false, timer: ReturnType<typeof setTimeout> | undefined;
/** Incrémenté à chaque modification locale : détecte les saisies faites pendant une synchro. */
let revision = 0;

const persist = () => LocalStore.saveSettings(settings);
function setState(s: State, msg = "") {
  if (s === state && msg === message) return;
  state = s; message = msg;
  hooks?.onStatus();
}

export const Sync = {
  get mode() { return settings.mode; },
  get state() { return state; },
  get message() { return message; },
  get lastSyncAt() { return settings.sync?.lastSyncAt; },
  get account() { return settings.account || ""; },
  get ids() { return settings.ids; },
  configured: googleConfigured,
  /** Charge Google en avance (accueil) : la fenêtre de connexion doit pouvoir s'ouvrir dès le clic. */
  prepare() { if (googleConfigured()) return loadGoogle(); return Promise.resolve(); },
  get googleReady() { return googleReady(); },

  /** Au démarrage : lit les réglages, choisit l'emplacement local, lance Google si besoin. */
  async init(h: Hooks): Promise<Mode> {
    hooks = h;
    const saved = await LocalStore.loadSettings<Settings>();
    if (!saved) await LocalStore.migrateStep4();
    settings = saved || { mode: null };
    LocalStore.use(settings.mode === "drive" ? "carnet" : "demo");
    if (settings.mode === "drive") {
      setState(hasToken() ? "syncing" : "auth");
      loadGoogle().catch(() => setState("error", "Google est injoignable pour l'instant."));
      setInterval(() => { if (document.visibilityState === "visible") run(); }, POLL);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
      addEventListener("online", () => run());
      addEventListener("offline", () => setState("offline"));
    } else setState("demo");
    return settings.mode;
  },

  /** Une modification locale vient d'être enregistrée. */
  changed() {
    revision++;
    if (settings.mode !== "drive") return;
    clearTimeout(timer);
    timer = setTimeout(run, DEBOUNCE);
  },

  /**
   * À appeler dans chaque geste de l'utilisateur (clic, toucher) : si la connexion Google
   * doit être renouvelée, c'est le seul moment où le navigateur autorise la fenêtre.
   */
  gesture() {
    if (settings.mode !== "drive" || hasToken() || !googleReady() || !navigator.onLine) return;
    if (state !== "auth" && state !== "error") return;
    setState("syncing");
    requestToken().then(() => run()).catch((e) => setState("auth", e.message));
  },

  /** Bouton « Synchroniser maintenant » (geste). */
  now() {
    if (!hasToken()) { if (state !== "auth") setState("auth"); this.gesture(); return; }
    run();
  },

  inviteLink() {
    const i = settings.ids;
    return i ? `${location.origin}${location.pathname}#${INVITE}=${[i.folder, i.carnet, i.photos, i.history].join(".")}` : "";
  },
  folderUrl() { return settings.ids ? `https://drive.google.com/drive/folders/${settings.ids.folder}` : ""; },

  /** Lien d'invitation présent dans l'adresse (#rejoindre=…) ou collé. */
  readInvite(text = location.hash): CarnetIds | null {
    const m = String(text).match(new RegExp(`${INVITE}=([\\w-]+)\\.([\\w-]+)\\.([\\w-]+)\\.([\\w-]+)`));
    return m ? { folder: m[1], carnet: m[2], photos: m[3], history: m[4] } : null;
  },
  clearInviteFromUrl() { if (location.hash.includes(INVITE)) history.replaceState(null, "", location.pathname + location.search); },

  async chooseDemo() {
    settings = { mode: "demo" };
    LocalStore.use("demo");
    await persist();
    setState("demo");
  },

  /**
   * « Créer notre carnet ». La fenêtre Google s'ouvre tout de suite : appeler dans le clic.
   * Crée le dossier, carnet.json, photos.json et historique/, partage si une adresse est donnée.
   */
  create(profile: ProfileId, email: string) {
    const token = requestToken(true);
    return (async () => {
      await token;
      const folder = await createFolder("Le Carnet Commun");
      const history = await createFolder("historique", folder);
      const db = emptyDb();
      db.activeProfile = profile;
      const files = toFiles(db);
      const carnet = await createFile("carnet.json", folder, files.carnet);
      const photos = await createFile("photos.json", folder, emptyPhotos());
      const ids = { folder, carnet, photos, history };
      const sync: SyncState = { carnetEtag: await getEtag(carnet), photosEtag: await getEtag(photos), carnetText: files.carnet, photosText: emptyPhotos(), lastSyncAt: Date.now() };
      let shared = false;
      if (email) { try { await shareWith(folder, email); shared = true; } catch { /* le lien d'invitation suffit */ } }
      settings = { mode: "drive", ids, sync, account: await whoAmI().catch(() => "") };
      await persist();
      LocalStore.use("carnet");
      return { db, shared };
    })();
  },

  /**
   * « Rejoindre le carnet ». Fenêtre Google tout de suite (dans le clic), puis le Picker
   * ne montre que les deux fichiers du carnet : un toucher sur « Sélectionner » suffit.
   */
  join(ids: CarnetIds, profile: ProfileId) {
    const token = requestToken(true);
    return (async () => {
      await token;
      const picked = await pickFiles([ids.carnet, ids.photos], "Rejoindre le carnet : sélectionne les deux fichiers");
      if (!picked.length) throw new Error("Rien n'a été sélectionné. Réessaie, et touche « Sélectionner ».");
      if (!picked.includes(ids.carnet) || !picked.includes(ids.photos)) throw new Error("Il faut sélectionner les deux fichiers : carnet.json et photos.json.");
      const local = emptyDb();
      local.activeProfile = profile;
      local.lists = [];
      local.profilesAt = -1; /* les prénoms du carnet rejoint l'emportent */
      const r = await syncOnce(local, driveRemote(ids), {});
      r.db.activeProfile = profile;
      settings = { mode: "drive", ids, sync: r.state, account: await whoAmI().catch(() => "") };
      await persist();
      LocalStore.use("carnet");
      return { db: r.db };
    })();
  },

  /** Oublie le carnet sur cet appareil (le Drive n'est pas touché). */
  async leave() {
    await LocalStore.clear("carnet");
    forgetToken();
    settings = { mode: null };
    await persist();
  },

  /** Réessaie au prochain passage (après une modification faite pendant une synchro, par exemple). */
  run: () => run(),
};

async function run() {
  if (settings.mode !== "drive" || !settings.ids) return;
  if (running) { again = true; return; }
  if (!hasToken()) { setState("auth"); return; }
  if (!navigator.onLine) { setState("offline"); return; }
  running = true;
  setState("syncing");
  const rev = revision;
  try {
    const r = await syncOnce(structuredClone(hooks.getDb()), driveRemote(settings.ids), settings.sync || {});
    let db = r.db;
    /* des saisies faites pendant la synchro : on les fusionne par-dessus (elles sont plus récentes) et on repasse */
    if (revision !== rev) { db = mergeDb(hooks.getDb(), db).db; again = true; }
    settings.sync = r.state;
    await persist();
    if (r.pulled || revision !== rev) hooks.applyDb(db);
    if (r.lost.length) hooks.onLost(r.lost);
    setState("ok");
    backup().catch(() => { /* l'instantané réessaiera demain */ });
  } catch (e) {
    if (e instanceof AuthError) { forgetToken(); setState("auth"); }
    else if (e instanceof OfflineError) setState("offline");
    else if (e instanceof AccessError) setState("lost", "Le carnet n'est plus accessible depuis ce compte (partage retiré ou fichier supprimé ?).");
    else { setState("error", (e as Error).message); again = false; }
  } finally {
    running = false;
    if (again) { again = false; clearTimeout(timer); timer = setTimeout(run, 400); }
  }
}

/* Un instantané par jour et par appareil dans historique/, 30 gardés (les plus vieux vont à la corbeille Drive). */
async function backup() {
  const ids = settings.ids, day = today();
  if (!ids || settings.lastBackup === day || !settings.sync?.carnetText) return;
  const who = hooks.getDb().activeProfile;
  await createFile(`carnet-${day}-${who}.json`, ids.history, settings.sync.carnetText);
  settings.lastBackup = day;
  await persist();
  const mine = (await listMine(ids.history)).filter((f) => f.name.startsWith("carnet-") && f.name.endsWith(`-${who}.json`)).sort((a, b) => a.name.localeCompare(b.name));
  for (const f of mine.slice(0, Math.max(0, mine.length - KEEP_BACKUPS))) await trash(f.id);
}
