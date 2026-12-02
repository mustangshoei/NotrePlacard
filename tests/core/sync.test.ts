import { describe, expect, it } from "vitest";
import { ConflictError, emptyPhotos, fromFiles, syncOnce, toFiles, type FileKey, type Remote, type SyncState } from "../../src/core/sync";
import { demoData, emptyDb } from "../../src/core/demo";
import { removeRecords } from "../../src/core/merge";
import { stamp, type Db } from "../../src/core/model";

/** Faux Drive en mémoire : étiquettes de version, écriture conditionnelle (412), compteur d'appels. */
class MemoryRemote implements Remote {
  files: Record<FileKey, { etag: string; text: string }>;
  calls = { etag: 0, read: 0, write: 0 };
  /** Action à jouer juste avant la prochaine écriture (simule l'autre appareil). */
  beforeWrite?: () => void;
  private n = 0;
  constructor(db: Db) {
    const f = toFiles(db);
    this.files = { carnet: { etag: "e0", text: f.carnet }, photos: { etag: "p0", text: f.photos } };
  }
  async etag(file: FileKey) { this.calls.etag++; return this.files[file].etag; }
  async read(file: FileKey) { this.calls.read++; return { ...this.files[file] }; }
  async write(file: FileKey, text: string, ifMatch: string | undefined) {
    this.calls.write++;
    const hook = this.beforeWrite; this.beforeWrite = undefined; hook?.();
    if (ifMatch !== undefined && ifMatch !== this.files[file].etag) throw new ConflictError();
    const etag = `${file[0]}${++this.n}`;
    this.files[file] = { etag, text };
    return etag;
  }
  /** L'autre appareil écrit directement (avec sa propre fusion). */
  external(mutate: (db: Db) => void) {
    const db = fromFiles(this.files.carnet.text, this.files.photos.text)!;
    mutate(db);
    const f = toFiles(db);
    this.files.carnet = { etag: `x${++this.n}`, text: f.carnet };
    this.files.photos = { etag: `y${++this.n}`, text: f.photos };
  }
}

const NOW = 1_800_000_000_000;
let clock = NOW;
const opts = { now: () => ++clock, backoff: 0 };
const clone = (d: Db): Db => JSON.parse(JSON.stringify(d));
const PHOTO = "data:image/jpeg;base64,QUJD";

describe("format des fichiers", () => {
  it("sépare les photos, retire le profil de l'appareil, et se relit à l'identique", () => {
    const db = demoData(NOW);
    db.stock[0].photo = PHOTO;
    const f = toFiles(db);
    expect(f.carnet).not.toContain("base64");
    expect(JSON.parse(f.carnet).activeProfile).toBeUndefined();
    expect(JSON.parse(f.photos).photos).toEqual({ s1: PHOTO });
    const back = fromFiles(f.carnet, f.photos)!;
    expect(back.stock[0].photo).toBe(PHOTO);
    expect(toFiles(back)).toEqual(f);
  });
  it("garde les champs inconnus d'une version plus récente", () => {
    const db: any = demoData(NOW);
    db.futur = { a: 1 };
    expect(JSON.parse(toFiles(db).carnet).futur).toEqual({ a: 1 });
  });
  it("un carnet illisible est refusé, des photos illisibles sont ignorées", () => {
    expect(fromFiles("pas du json", emptyPhotos())).toBeNull();
    expect(fromFiles(toFiles(emptyDb(NOW)).carnet, "???")).not.toBeNull();
  });
});

describe("syncOnce", () => {
  it("premier passage : relit, n'écrit rien si rien n'a changé", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const r = await syncOnce(clone(db), remote, {}, opts);
    expect(r.pushed).toBe(false);
    expect(remote.calls.write).toBe(0);
    expect(r.state.carnetEtag).toBe("e0");
  });

  it("ensuite, sans changement nulle part : une seule lecture légère", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const first = await syncOnce(clone(db), remote, {}, opts);
    remote.calls = { etag: 0, read: 0, write: 0 };
    await syncOnce(first.db, remote, first.state, opts);
    expect(remote.calls).toEqual({ etag: 1, read: 0, write: 0 });
  });

  it("envoie ma modification", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const s1 = await syncOnce(clone(db), remote, {}, opts);
    s1.db.stock[0].qty = 42; s1.db.stock[0].last = stamp("lui", "modifié", ++clock);
    const s2 = await syncOnce(s1.db, remote, s1.state, opts);
    expect(s2.pushed).toBe(true);
    expect(fromFiles(remote.files.carnet.text, remote.files.photos.text)!.stock[0].qty).toBe(42);
  });

  it("reçoit la modification de l'autre et garde la mienne (articles différents)", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const s1 = await syncOnce(clone(db), remote, {}, opts);
    remote.external((d) => { d.stock[1].qty = 7; d.stock[1].last = stamp("elle", "modifié", ++clock); });
    s1.db.stock[0].qty = 42; s1.db.stock[0].last = stamp("lui", "modifié", ++clock);
    const s2 = await syncOnce(s1.db, remote, s1.state, opts);
    expect(s2.pulled).toBe(true);
    expect(s2.db.stock[0].qty).toBe(42);
    expect(s2.db.stock[1].qty).toBe(7);
    const onDrive = fromFiles(remote.files.carnet.text, remote.files.photos.text)!;
    expect([onDrive.stock[0].qty, onDrive.stock[1].qty]).toEqual([42, 7]);
  });

  it("conflit d'écriture (412) : relit, refusionne, réécrit — rien n'est perdu", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const s1 = await syncOnce(clone(db), remote, {}, opts);
    s1.db.cart[0].qty = 3; s1.db.cart[0].last = stamp("lui", "modifié", ++clock);
    /* l'autre écrit pile entre ma lecture et mon écriture */
    remote.beforeWrite = () => remote.external((d) => { d.wishes[0].fav = false; d.wishes[0].last = stamp("elle", "modifié", ++clock); });
    const s2 = await syncOnce(s1.db, remote, s1.state, opts);
    const onDrive = fromFiles(remote.files.carnet.text, remote.files.photos.text)!;
    expect(onDrive.cart[0].qty).toBe(3);
    expect(onDrive.wishes[0].fav).toBe(false);
    expect(s2.db.wishes[0].fav).toBe(false);
  });

  it("même article modifié des deux côtés : le plus récent gagne, ma perte est signalée", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const s1 = await syncOnce(clone(db), remote, {}, opts);
    s1.db.stock[0].qty = 1; s1.db.stock[0].last = stamp("lui", "modifié", ++clock);
    remote.external((d) => { d.stock[0].qty = 2; d.stock[0].last = stamp("elle", "modifié", ++clock); });
    const s2 = await syncOnce(s1.db, remote, s1.state, opts);
    expect(s2.db.stock[0].qty).toBe(2);
    expect(s2.lost.map((l) => l.coll)).toEqual(["stock"]);
  });

  it("une suppression part sur le Drive et y reste", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const s1 = await syncOnce(clone(db), remote, {}, opts);
    removeRecords(s1.db, "cart", ["c1"], ++clock);
    await syncOnce(s1.db, remote, s1.state, opts);
    const onDrive = fromFiles(remote.files.carnet.text, remote.files.photos.text)!;
    expect(onDrive.cart.map((c) => c.id)).not.toContain("c1");
    expect(onDrive.deleted?.["cart:c1"]).toBeGreaterThan(0);
  });

  it("une photo ajoutée chez l'un arrive chez l'autre, via photos.json", async () => {
    const base = demoData(NOW), remote = new MemoryRemote(base);
    const a = await syncOnce(clone(base), remote, {}, opts);
    const b = await syncOnce(clone(base), remote, {}, opts);
    a.db.stock[2].photo = PHOTO; a.db.stock[2].last = stamp("lui", "modifié", ++clock);
    await syncOnce(a.db, remote, a.state, opts);
    expect(remote.files.carnet.text).not.toContain("base64");
    const b2 = await syncOnce(b.db, remote, b.state, opts);
    expect(b2.db.stock[2].photo).toBe(PHOTO);
  });

  it("le profil actif reste celui de l'appareil", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const mine = clone(db); mine.activeProfile = "lui";
    const r = await syncOnce(mine, remote, {}, opts);
    expect(r.db.activeProfile).toBe("lui");
  });

  it("abandonne après plusieurs conflits d'affilée (l'appelant réessaiera plus tard)", async () => {
    const db = demoData(NOW), remote = new MemoryRemote(db);
    const s1 = await syncOnce(clone(db), remote, {}, opts);
    s1.db.stock[0].qty = 9; s1.db.stock[0].last = stamp("lui", "modifié", ++clock);
    const always = () => remote.external((d) => { (d as any).note = String(clock++); (remote.beforeWrite = always); });
    remote.beforeWrite = always;
    await expect(syncOnce(s1.db, remote, s1.state as SyncState, { ...opts, tries: 3 })).rejects.toBeInstanceOf(ConflictError);
  });
});
