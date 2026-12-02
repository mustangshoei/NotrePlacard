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
