/*
 * Moteur de synchro (côté navigateur) : quand synchroniser, avec quel jeton, et quoi afficher.
 * La logique de fusion et d'écriture conditionnelle est dans le cœur (src/core/sync.ts).
 *
 * - Après chaque modification locale (petit délai pour grouper), toutes les 20 s quand l'appli
 *   est visible, au retour au premier plan et au retour du réseau.
 * - Connexion Google : par fenêtre sur PC (renouvelée au premier geste), par redirection sur
 *   téléphone (la fenêtre s'y perd quand le navigateur décharge l'onglet). Sur téléphone, à
 *   l'ouverture, un passage éclair et silencieux chez Google renouvelle la connexion.
 * - Hors ligne : rien n'est perdu, tout part au retour du réseau.
 */
import { emptyDb, emptyPhotos, mergeDb, syncOnce, today, toFiles, type Db, type Lost, type ProfileId, type SyncState } from "../core";
import { AccessError, AuthError, OfflineError, createFile, createFolder, driveRemote, getEtag, listMine, shareWith, trash, whoAmI, type CarnetIds } from "../drive/api";
import {
  forgetToken, googleConfigured, googleReady, hasToken, loadGoogle, pickFiles, redirectForToken, requestToken,
  takeTokenFromUrl, useRedirect, type RedirectBack,
} from "../drive/google";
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

/** Action à reprendre après la connexion par redirection. */
type Pending =
  | { kind: "create"; profile: ProfileId; email: string }
  | { kind: "join"; ids: CarnetIds; profile: ProfileId }
  | { kind: "sync" };

export interface Resumed {
  kind: Pending["kind"];
  profile?: ProfileId;
  ids?: CarnetIds;
  promise?: Promise<{ db: Db; shared?: boolean }>;
  error?: string;
}

const POLL = 20_000, DEBOUNCE = 1_200, KEEP_BACKUPS = 30, SILENT_EVERY = 5 * 60_000;
const INVITE = "rejoindre", SILENT_KEY = "carnet-commun:silent-at";

let settings: Settings = { mode: null };
let hooks: Hooks;
let state: State = "demo", message = "";
let running = false, again = false, timer: ReturnType<typeof setTimeout> | undefined;
/** Incrémenté à chaque modification locale : détecte les saisies faites pendant une synchro. */
let revision = 0;
/** Retour de Google après une redirection (téléphones) : jeton et action à reprendre. */
let back: RedirectBack | null = null;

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
  prepare() { return googleConfigured() ? loadGoogle() : Promise.resolve(); },
  get googleReady() { return googleReady(); },
  /** Téléphone : connexion par redirection (pas de fenêtre). */
  get redirectMode() { return useRedirect(); },

  /** Au démarrage : lit les réglages, choisit l'emplacement local, lance Google si besoin. */
  async init(h: Hooks): Promise<Mode> {
    hooks = h;
    back = takeTokenFromUrl();
    const saved = await LocalStore.loadSettings<Settings>();
    if (!saved) await LocalStore.migrateStep4();
    settings = saved || { mode: null };
    LocalStore.use(settings.mode === "drive" ? "carnet" : "demo");
    if (settings.mode === "drive") {
      setState(hasToken() ? "syncing" : "auth");
      /* téléphone sans jeton : passage éclair et silencieux chez Google (au plus une fois toutes les 5 min) */
      if (!hasToken() && useRedirect() && navigator.onLine && !back) {
        let last = 0;
        try { last = Number(localStorage.getItem(SILENT_KEY)) || 0; } catch { /* rien */ }
        if (Date.now() - last > SILENT_EVERY) {
          try { localStorage.setItem(SILENT_KEY, String(Date.now())); } catch { /* rien */ }
          redirectForToken("none", { kind: "sync" } satisfies Pending);
          return new Promise<Mode>(() => {}); /* la page part chez Google */
        }
      }
      loadGoogle().catch(() => { if (!useRedirect()) setState("error", "Google est injoignable pour l'instant."); });
      setInterval(() => { if (document.visibilityState === "visible") run(); }, POLL);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") run(); });
      addEventListener("online", () => run());
      addEventListener("offline", () => setState("offline"));
    } else setState("demo");
    return settings.mode;
  },

  /** Au retour de Google (téléphone) : l'action interrompue par la redirection, à reprendre. */
  resume(): Resumed | null {
    if (!back) return null;
    const b = back; back = null;
    const pending = b.pending as Pending | null;
    if (b.silentFailed) { setState("auth"); return null; }
    if (b.error || !pending) {
      return { kind: pending?.kind || "sync", error: b.error || "Connexion interrompue.", ...(pending && pending.kind !== "sync" ? { profile: pending.profile } : {}), ...(pending?.kind === "join" ? { ids: pending.ids } : {}) };
    }
    if (pending.kind === "create") return { kind: "create", profile: pending.profile, promise: createWithToken(pending.profile, pending.email) };
    if (pending.kind === "join") return { kind: "join", profile: pending.profile, ids: pending.ids, promise: joinWithToken(pending.ids, pending.profile) };
    run();
    return { kind: "sync" };
  },

  /** Une modification locale vient d'être enregistrée. */
  changed() {
    revision++;
    if (settings.mode !== "drive") return;
    clearTimeout(timer);
    timer = setTimeout(run, DEBOUNCE);
  },

  /**
   * PC : à appeler dans chaque geste de l'utilisateur. Si la connexion Google doit être
   * renouvelée, c'est le seul moment où le navigateur autorise la fenêtre.
   * Téléphone : rien (on ne détourne pas les touchers ; bouton « Synchroniser maintenant »).
   */
  gesture() {
    if (useRedirect()) return;
    if (settings.mode !== "drive" || hasToken() || !googleReady() || !navigator.onLine) return;
    if (state !== "auth" && state !== "error") return;
    setState("syncing");
    requestToken().then(() => run()).catch((e) => setState("auth", e.message));
  },

  /** Bouton « Synchroniser maintenant » (geste). */
  now() {
    if (!hasToken() && useRedirect()) { redirectForToken("", { kind: "sync" } satisfies Pending); return; }
    if (!hasToken()) { if (state !== "auth") setState("auth"); this.gesture(); return; }
    run();
  },

  inviteLink() {
    const i = settings.ids;
    return i ? `${new URL("./", location.href).href.split("#")[0]}#${INVITE}=${[i.folder, i.carnet, i.photos, i.history].join(".")}` : "";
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

  /** « Créer notre carnet ». À appeler dans le clic (PC : la fenêtre Google s'ouvre tout de suite). */
  create(profile: ProfileId, email: string): Promise<{ db: Db; shared: boolean }> {
    if (useRedirect()) { redirectForToken("consent", { kind: "create", profile, email } satisfies Pending); return new Promise(() => {}); }
    return requestToken(true).then(() => createWithToken(profile, email));
  },

  /** « Rejoindre le carnet ». À appeler dans le clic (PC : la fenêtre Google s'ouvre tout de suite). */
  join(ids: CarnetIds, profile: ProfileId): Promise<{ db: Db }> {
    if (useRedirect()) { redirectForToken("consent", { kind: "join", ids, profile } satisfies Pending); return new Promise(() => {}); }
    return requestToken(true).then(() => joinWithToken(ids, profile));
  },

  /** Oublie le carnet sur cet appareil (le Drive n'est pas touché). */
  async leave() {
    await LocalStore.clear("carnet");
    forgetToken();
    settings = { mode: null };
    await persist();
  },

  /** Relance une synchro (après la création ou la jonction, par exemple). */
  run: () => run(),
};

/* Crée le dossier, carnet.json, photos.json et historique/, et partage si une adresse est donnée (jeton déjà obtenu). */
async function createWithToken(profile: ProfileId, email: string) {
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
}

/* Le Picker ne montre que les deux fichiers du carnet : un toucher sur « Sélectionner » suffit (jeton déjà obtenu). */
async function joinWithToken(ids: CarnetIds, profile: ProfileId) {
  /* un fichier à la fois : sur téléphone, le Picker ne permet pas toujours d'en cocher deux */
  const steps: [string, string][] = [[ids.carnet, "Étape 1 sur 2 : sélectionne carnet.json"], [ids.photos, "Étape 2 sur 2 : sélectionne photos.json"]];
  for (const [id, title] of steps) {
    const picked = await pickFiles([id], title);
    if (!picked.includes(id)) throw new Error("Rien n'a été sélectionné. Réessaie, et touche le fichier puis « Sélectionner ».");
  }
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
}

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
