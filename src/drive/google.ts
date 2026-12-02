/*
 * Connexion Google (Google Identity Services, modèle « jeton ») et Google Picker.
 * Le jeton vit en mémoire seulement (1 h). Le renouveler ouvre une petite fenêtre Google :
 * on ne le fait qu'en réponse à un geste de l'utilisateur (spike, test T1).
 */
import config from "../../config/google.json";

export const SCOPE = "https://www.googleapis.com/auth/drive.file";
export const GOOGLE = { clientId: config.clientId, apiKey: config.apiKey, appId: config.appId };
export const googleConfigured = () => !!(GOOGLE.clientId && GOOGLE.apiKey && GOOGLE.appId);

declare global {
  interface Window { google?: any; gapi?: any }
}

let token = "", expiresAt = 0, client: any = null, pending: { resolve: (v: any) => void; reject: (e: Error) => void } | null = null;

const loadScript = (src: string) => new Promise<void>((resolve, reject) => {
  if (document.querySelector(`script[src="${src}"]`)) return resolve();
  const s = document.createElement("script");
  s.src = src; s.async = true;
  s.onload = () => resolve();
  s.onerror = () => reject(new Error("Impossible de joindre Google (réseau ou bloqueur ?)"));
  document.head.appendChild(s);
});

let libs: Promise<void> | null = null;
/** Charge les bibliothèques Google (une fois). À lancer tôt, pour pouvoir ouvrir la fenêtre dès le premier geste. */
export function loadGoogle() {
  libs ??= Promise.all([loadScript("https://accounts.google.com/gsi/client"), loadScript("https://apis.google.com/js/api.js")])
    .then(async () => {
      for (let i = 0; i < 50 && !(window.google?.accounts?.oauth2 && window.gapi); i++) await new Promise((r) => setTimeout(r, 100));
      if (!window.google?.accounts?.oauth2) throw new Error("Bibliothèque de connexion Google indisponible");
      client = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE.clientId, scope: SCOPE,
        callback: (r: any) => { const p = pending; pending = null; if (!p) return; r.error ? p.reject(new Error(r.error_description || r.error)) : p.resolve(r); },
        error_callback: (e: any) => { const p = pending; pending = null; p?.reject(new Error(e?.type === "popup_closed" ? "Fenêtre Google fermée" : e?.message || e?.type || "Connexion interrompue")); },
      });
    })
    .catch((e) => { libs = null; throw e; });
  return libs;
}
export const googleReady = () => !!client;

export const hasToken = () => !!token && Date.now() < expiresAt - 60_000;
export const getToken = () => (hasToken() ? token : "");
export const forgetToken = () => { token = ""; expiresAt = 0; };

/**
 * Demande un jeton. À appeler DIRECTEMENT dans un gestionnaire de clic ou de toucher :
 * sinon le navigateur bloque la fenêtre. `first` : première fois (choix du compte, consentement).
 */
export function requestToken(first = false): Promise<string> {
  if (!client) return Promise.reject(new Error("Google n'est pas encore chargé, réessaie dans un instant."));
  return new Promise<any>((resolve, reject) => {
    pending?.reject(new Error("Demande remplacée"));
    pending = { resolve, reject };
    client.requestAccessToken(first ? { prompt: "consent" } : { prompt: "" });
  }).then((r) => {
    if (!window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) throw new Error("L'accès à Drive n'a pas été autorisé (case décochée ?).");
    token = r.access_token;
    expiresAt = Date.now() + Number(r.expires_in) * 1000;
    return token;
  });
}

/* ---------- Connexion par redirection (téléphones) ----------
 * Sur mobile, la fenêtre de connexion s'ouvre dans un nouvel onglet et le navigateur peut
 * décharger l'onglet de l'appli pendant ce temps (vu sur Samsung Internet) : la réponse se perd.
 * On redirige donc toute la page vers Google, qui la renvoie ici avec le jeton dans l'adresse.
 */
const OAUTH_KEY = "carnet-commun:oauth";
/** Téléphone ou tablette : connexion par redirection plutôt que par fenêtre. */
export const useRedirect = () => matchMedia("(pointer: coarse)").matches;
const redirectUri = () => new URL("./", location.href).href.split("#")[0];

/** Part chez Google. `prompt` : "consent" (première fois), "none" (silencieux), "" (normal). `pending` : l'action à reprendre au retour. */
export function redirectForToken(prompt: "consent" | "none" | "", pending: unknown) {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  sessionStorage.setItem(OAUTH_KEY, JSON.stringify({ state, pending }));
  const p = new URLSearchParams({ client_id: GOOGLE.clientId, redirect_uri: redirectUri(), response_type: "token", scope: SCOPE, include_granted_scopes: "true", state });
  if (prompt) p.set("prompt", prompt);
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${p}`);
}

export interface RedirectBack { pending: any; error?: string; silentFailed?: boolean }
/** Au démarrage : récupère le jeton renvoyé par Google dans l'adresse (et l'efface de l'adresse). */
export function takeTokenFromUrl(): RedirectBack | null {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has("access_token") && !h.has("error")) return null;
  let saved: { state: string; pending: any } | null = null;
  try { saved = JSON.parse(sessionStorage.getItem(OAUTH_KEY) || "null"); } catch { /* rien */ }
  sessionStorage.removeItem(OAUTH_KEY);
  history.replaceState(null, "", location.pathname + location.search);
  if (!saved || h.get("state") !== saved.state) return { pending: null, error: "Réponse de Google inattendue : réessaie." };
  const err = h.get("error");
  if (err) {
    if (["interaction_required", "login_required", "consent_required"].includes(err)) return { pending: saved.pending, silentFailed: true };
    return { pending: saved.pending, error: err === "access_denied" ? "Accès refusé dans la fenêtre Google." : `Google a répondu : ${err}` };
  }
  if (!(h.get("scope") || "").split(" ").includes(SCOPE)) return { pending: saved.pending, error: "L'accès à Drive n'a pas été autorisé (case décochée ?)." };
  token = h.get("access_token") || "";
  expiresAt = Date.now() + Number(h.get("expires_in") || 3600) * 1000;
  return { pending: saved.pending };
}

/* ---------- Picker ---------- */
async function loadPicker() {
  await loadGoogle();
  if (!window.google?.picker) await new Promise<void>((res, rej) => window.gapi.load("picker", { callback: res, onerror: () => rej(new Error("Picker indisponible")) }));
}

/** Ouvre le Picker sur des fichiers précis (lien d'invitation) ; renvoie les ID choisis ([] si annulé). */
export async function pickFiles(fileIds: string[], title: string): Promise<string[]> {
  await loadPicker();
  const P = window.google.picker;
  return new Promise((resolve) => {
    const view = new P.DocsView();
    view.setFileIds(fileIds.join(","));
    view.setMode(P.DocsViewMode.LIST);
    new P.PickerBuilder()
      .setOAuthToken(token).setDeveloperKey(GOOGLE.apiKey).setAppId(GOOGLE.appId).setLocale("fr")
      .enableFeature(P.Feature.SUPPORT_DRIVES).enableFeature(P.Feature.MULTISELECT_ENABLED)
      .setTitle(title).addView(view)
      .setCallback((d: any) => {
        const action = d[P.Response.ACTION];
        if (action === P.Action.PICKED) resolve(d[P.Response.DOCUMENTS].map((x: any) => x[P.Document.ID]));
        else if (action === P.Action.CANCEL) resolve([]);
      })
      .build().setVisible(true);
  });
}
