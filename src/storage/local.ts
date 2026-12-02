/*
 * Copie locale du carnet : IndexedDB d'abord (durable, gros volumes, photos),
 * localStorage en repli (navigation privée de certains navigateurs).
 * Les autres onglets de l'appli sont prévenus de chaque enregistrement.
 */
import { demoData, demoPrices, normalize, type Db } from "../core";
import { idbGet, idbSet } from "./idb";

const KEY = "carnet";
/** Clé du prototype et du socle : migrée vers IndexedDB au premier lancement. */
const LEGACY = "carnet-commun:versions";
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("carnet-commun") : null;

function fromLegacy(): Db | null {
  try { return normalize(JSON.parse(localStorage.getItem(LEGACY) || "null"), demoPrices); } catch { return null; }
}

export const LocalStore = {
  /** Dernier enregistrement réussi ? */
  ok: true,
  /** Où le carnet est gardé, pour la fiche d'état. */
  where: "IndexedDB" as "IndexedDB" | "localStorage" | "nulle part",

  async load(): Promise<Db> {
    try {
      const d = normalize(await idbGet(KEY), demoPrices);
      if (d) return d;
      const old = fromLegacy();
      if (old) {
        await idbSet(KEY, old);
        try { localStorage.removeItem(LEGACY); } catch { /* rien */ }
        return old;
      }
    } catch {
      this.where = "localStorage";
      const old = fromLegacy();
      if (old) return old;
    }
    return demoData();
  },

  async save(d: Db) {
    d.updatedAt = Date.now();
    const snapshot = structuredClone(d);
    try {
      await idbSet(KEY, snapshot);
      this.ok = true; this.where = "IndexedDB";
    } catch {
      try { localStorage.setItem(LEGACY, JSON.stringify(snapshot)); this.ok = true; this.where = "localStorage"; }
      catch { this.ok = false; this.where = "nulle part"; }
    }
    if (this.ok) channel?.postMessage({ saved: snapshot.updatedAt });
    askPersistence();
  },

  /** Appelé quand un autre onglet a enregistré. */
  onExternalSave(cb: () => void) {
    channel?.addEventListener("message", (e) => { if (e.data?.saved) cb(); });
  },
};

/* Demande au navigateur de ne pas effacer le carnet quand l'espace manque (une seule fois). */
let asked = false;
function askPersistence() {
  if (asked) return;
  asked = true;
  navigator.storage?.persist?.().catch(() => {});
}
