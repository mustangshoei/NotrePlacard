/*
 * Copie locale du carnet : IndexedDB d'abord (durable, gros volumes, photos),
 * localStorage en repli (navigation privée de certains navigateurs).
 * Deux emplacements : "carnet" (le vrai, synchronisé avec Drive) et "demo".
 * Les autres onglets de l'appli sont prévenus de chaque enregistrement.
 */
import { demoData, demoPrices, emptyDb, normalize, type Db } from "../core";
import { idbGet, idbSet } from "./idb";

export type Slot = "carnet" | "demo";
/** Clé du prototype et du socle (données de démo) : reprise dans l'emplacement "demo". */
const LEGACY = "carnet-commun:versions";
const SETTINGS = "settings";
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("carnet-commun") : null;

function fromLegacy(): Db | null {
  try { return normalize(JSON.parse(localStorage.getItem(LEGACY) || "null"), demoPrices); } catch { return null; }
}

let slot: Slot = "demo";

export const LocalStore = {
  /** Dernier enregistrement réussi ? */
  ok: true,
  /** Où le carnet est gardé, pour la fiche d'état. */
  where: "IndexedDB" as "IndexedDB" | "localStorage" | "nulle part",

  use(s: Slot) { slot = s; },
  get slot() { return slot; },

  async load(): Promise<Db> {
    const fallback = () => (slot === "demo" ? demoData() : emptyDb());
    try {
      const d = normalize(await idbGet(slot), demoPrices);
      if (d) return d;
      if (slot === "demo") {
        const old = fromLegacy();
        if (old) {
          await idbSet("demo", old);
          try { localStorage.removeItem(LEGACY); } catch { /* rien */ }
          return old;
        }
      }
    } catch {
      this.where = "localStorage";
      if (slot === "demo") { const old = fromLegacy(); if (old) return old; }
      try { const d = normalize(JSON.parse(localStorage.getItem(`carnet-commun:${slot}`) || "null")); if (d) return d; } catch { /* rien */ }
    }
    return fallback();
  },

  async save(d: Db) {
    d.updatedAt = Date.now();
    const snapshot = structuredClone(d), target = slot;
    try {
      await idbSet(target, snapshot);
      this.ok = true; this.where = "IndexedDB";
    } catch {
      try { localStorage.setItem(target === "demo" ? LEGACY : `carnet-commun:${target}`, JSON.stringify(snapshot)); this.ok = true; this.where = "localStorage"; }
      catch { this.ok = false; this.where = "nulle part"; }
    }
    if (this.ok) channel?.postMessage({ saved: snapshot.updatedAt, slot: target });
    askPersistence();
  },

  async clear(s: Slot) {
    try { await idbSet(s, null); } catch { /* rien */ }
    try { localStorage.removeItem(`carnet-commun:${s}`); } catch { /* rien */ }
  },

  /** Appelé quand un autre onglet a enregistré dans l'emplacement courant. */
  onExternalSave(cb: () => void) {
    channel?.addEventListener("message", (e) => { if (e.data?.saved && e.data.slot === slot) cb(); });
  },

  /* ---------- réglages de l'appareil (mode, carnet rejoint, état de synchro) ---------- */
  async loadSettings<T>(): Promise<T | null> {
    try { return ((await idbGet<T>(SETTINGS)) ?? null); }
    catch (e) {
      /* repli localStorage ; s'il est vide, on ne fait PAS comme si c'était un premier lancement
         (on proposerait de recréer un carnet) : on remonte l'erreur */
      let fallback: T | null = null;
      try { fallback = JSON.parse(localStorage.getItem("carnet-commun:settings") || "null"); } catch { /* rien */ }
      if (fallback) return fallback;
      throw e;
    }
  },
  async saveSettings(s: unknown) {
    try { await idbSet(SETTINGS, structuredClone(s)); }
    catch { try { localStorage.setItem("carnet-commun:settings", JSON.stringify(s)); } catch { /* rien */ } }
  },
  /** Version 4 : le carnet de démo était rangé sous "carnet" ; on le déplace sous "demo". */
  async migrateStep4() {
    try {
      const old = await idbGet("carnet");
      if (old && !(await idbGet("demo"))) await idbSet("demo", old);
      if (old) await idbSet("carnet", null);
    } catch { /* rien */ }
  },
};

/* Demande au navigateur de ne pas effacer le carnet quand l'espace manque (une seule fois). */
let asked = false;
function askPersistence() {
  if (asked) return;
  asked = true;
  navigator.storage?.persist?.().catch(() => {});
}
