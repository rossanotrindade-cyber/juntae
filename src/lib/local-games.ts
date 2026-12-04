"use client";
/**
 * Armazenamento no aparelho (IndexedDB). Sem IndexedDB (modo privado restrito), cai para memória e
 * a interface avisa que os jogos não sobreviverão ao fechar a aba.
 */
import type { LocalGame } from "@/domain/sync";

const DB = "juntae";
const STORE = "games";
let memory: LocalGame[] | null = null;

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: "game.id" }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(r.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export async function storageKind(): Promise<"indexeddb" | "memory"> {
  const db = await open();
  db?.close();
  return db ? "indexeddb" : "memory";
}

/** Todos os registros, inclusive exclusões (tombstones) usadas na sincronização. */
export async function allLocalGames(): Promise<LocalGame[]> {
  const r = await tx<LocalGame[]>("readonly", (s) => s.getAll() as IDBRequest<LocalGame[]>);
  return r ?? (memory ??= []);
}

export async function putLocalGames(games: LocalGame[]): Promise<void> {
  const db = await open();
  if (!db) {
    const m = new Map((memory ??= []).map((g) => [g.game.id, g]));
    games.forEach((g) => m.set(g.game.id, g));
    memory = [...m.values()];
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");
    games.forEach((g) => t.objectStore(STORE).put(g));
    t.oncomplete = () => { db.close(); resolve(); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export async function markLocalDeleted(id: string): Promise<void> {
  const all = await allLocalGames();
  const g = all.find((x) => x.game.id === id);
  if (g) await putLocalGames([{ ...g, deletedAt: new Date().toISOString() }]);
}
