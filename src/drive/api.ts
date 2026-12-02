/*
 * Appels Drive (REST + fetch), tels que validés par le spike :
 * - lecture du contenu en v3 ;
 * - étiquette de version et écriture conditionnelle en v2 (If-Match respecté → 412 si périmé).
 */
import { ConflictError, type FileKey, type Remote } from "../core";
import { getToken } from "./google";

const G = "https://www.googleapis.com";
const ALL = "supportsAllDrives=true";
const FOLDER = "application/vnd.google-apps.folder";
const JSON_MIME = "application/json";

export class AuthError extends Error { constructor() { super("Connexion Google à renouveler"); } }
export class AccessError extends Error { constructor(public status: number) { super(`Le carnet n'est plus accessible (HTTP ${status})`); } }
export class OfflineError extends Error { constructor() { super("Pas de réseau"); } }

async function call(method: string, path: string, init: { body?: BodyInit; headers?: Record<string, string> } = {}) {
  const token = getToken();
  if (!token) throw new AuthError();
  let res: Response;
  try {
    res = await fetch(G + path, { method, body: init.body, cache: "no-store", headers: { Authorization: `Bearer ${token}`, ...init.headers } });
  } catch {
    throw navigator.onLine === false ? new OfflineError() : new OfflineError();
  }
  if (res.status === 401) throw new AuthError();
  if (res.status === 412) throw new ConflictError();
  if (res.status === 403 || res.status === 404) throw new AccessError(res.status);
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error?.message || msg; } catch { /* rien */ }
    throw new Error(`Drive : ${msg} (HTTP ${res.status})`);
  }
  return res;
}
const json = async (method: string, path: string, init?: Parameters<typeof call>[2]) => (await call(method, path, init)).json();

export const getEtag = async (id: string): Promise<string> => (await json("GET", `/drive/v2/files/${id}?${ALL}&fields=etag`)).etag;
export const readText = async (id: string) => (await call("GET", `/drive/v3/files/${id}?alt=media&${ALL}`)).text();
export async function writeText(id: string, text: string, ifMatch?: string): Promise<string> {
  const headers: Record<string, string> = { "Content-Type": JSON_MIME };
  if (ifMatch) headers["If-Match"] = ifMatch;
  return (await json("PUT", `/upload/drive/v2/files/${id}?uploadType=media&${ALL}&fields=etag`, { headers, body: text })).etag;
}

export async function createFolder(name: string, parent?: string): Promise<string> {
  const body = JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) });
  return (await json("POST", `/drive/v3/files?${ALL}&fields=id`, { headers: { "Content-Type": JSON_MIME }, body })).id;
}
export async function createFile(name: string, parent: string, text: string, mime = JSON_MIME): Promise<string> {
  const b = "carnet" + Math.random().toString(36).slice(2);
  const meta = JSON.stringify({ name, mimeType: mime, parents: [parent] });
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n${text}\r\n--${b}--`;
  return (await json("POST", `/upload/drive/v3/files?uploadType=multipart&${ALL}&fields=id`, { headers: { "Content-Type": `multipart/related; boundary=${b}` }, body })).id;
}
/** Partage en écriture (le test A2 du spike a montré que l'appli peut le faire elle-même). */
export const shareWith = (id: string, email: string) =>
  json("POST", `/drive/v3/files/${id}/permissions?${ALL}&sendNotificationEmail=true`, {
    headers: { "Content-Type": JSON_MIME }, body: JSON.stringify({ type: "user", role: "writer", emailAddress: email }),
  });
/** Nom du compte connecté (affiché dans la fiche d'état). */
export const whoAmI = async (): Promise<string> => {
  const u = (await json("GET", "/drive/v3/about?fields=user(displayName,emailAddress)")).user;
  return u?.displayName || u?.emailAddress || "";
};
/** Mes fichiers dans un dossier (avec drive.file, seulement ceux créés par l'appli pour moi). */
export async function listMine(folderId: string): Promise<{ id: string; name: string }[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  return (await json("GET", `/drive/v3/files?q=${q}&${ALL}&includeItemsFromAllDrives=true&pageSize=200&fields=files(id,name)&orderBy=name`)).files || [];
}
/** Corbeille Drive (récupérable 30 jours), jamais de suppression définitive. */
export const trash = (id: string) =>
  json("PATCH", `/drive/v3/files/${id}?${ALL}&fields=id`, { headers: { "Content-Type": JSON_MIME }, body: JSON.stringify({ trashed: true }) });

export interface CarnetIds { folder: string; carnet: string; photos: string; history: string }

/** Le transport de la synchro (src/core/sync.ts) branché sur les deux fichiers du carnet. */
export function driveRemote(ids: CarnetIds): Remote {
  const id = (f: FileKey) => (f === "carnet" ? ids.carnet : ids.photos);
  return {
    etag: (f) => getEtag(id(f)),
    async read(f) {
      /* étiquette lue AVANT le contenu : au pire elle est périmée et l'écriture suivante obtient un 412 → on relit */
      const etag = await getEtag(id(f));
      return { etag, text: await readText(id(f)) };
    },
    write: (f, text, ifMatch) => writeText(id(f), text, ifMatch),
  };
}
