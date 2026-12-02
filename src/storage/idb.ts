/* IndexedDB minimal (sans dépendance) : un magasin clé → valeur. */
const NAME = "carnet-commun", STORE = "kv";

let connection: Promise<IDBDatabase> | null = null;
function conn() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const late = setTimeout(() => reject(new Error("Le stockage du navigateur (IndexedDB) ne répond pas. Ferme les autres onglets du carnet, puis recharge.")), 8000);
    const req = indexedDB.open(NAME, 1);
    req.addEventListener("success", () => clearTimeout(late));
    req.addEventListener("error", () => clearTimeout(late));
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("IndexedDB bloquée par un autre onglet"));
  }).catch((e) => { connection = null; throw e; });
  return connection;
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await conn();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await conn();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
