// The original file of a check whose upload is not finished, kept in this browser (IndexedDB) until storage has it. A
// closed tab stops an upload: with the file kept here, SALEEM sends it as soon as it is opened again in this browser.
// Only the account that chose the file can use it; it is deleted once stored, at sign-out, and after a day.
// Best effort: without IndexedDB (or without space) the upload works as before, it just cannot be recovered.

export interface KeptFile {
  /** The submission. */
  id: string;
  userId: string;
  /** Where the file belongs in the `media` bucket. */
  path: string;
  file: File;
  savedAt: number;
  /** The resumable upload already begun for it (resumable.ts). */
  uploadUrl?: string;
}

const DB = "saleem-uploads";
const STORE = "originals";
export const KEPT_FOR_MS = 24 * 3_600_000;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("blocked"));
  });
}

/** A browser storage that never answers must not hold up a check or a sign-out. */
const PATIENCE_MS = 5_000;

/** Runs one request in its own transaction; resolves once it is really written, with `null` when storage is unavailable. */
const run = <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>) =>
  Promise.race([
    request(mode, work),
    new Promise<null>((r) => setTimeout(() => r(null), PATIENCE_MS)),
  ]);

async function request<T>(
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  try {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = work(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export const keepFile = (f: KeptFile) => run("readwrite", (s) => s.put(f));
export const dropFile = (id: string) => run("readwrite", (s) => s.delete(id));
export const dropAllFiles = () => run("readwrite", (s) => s.clear());
export const keptFile = async (id: string): Promise<KeptFile | null> =>
  (await run<KeptFile | undefined>("readonly", (s) => s.get(id))) ?? null;

/** This account's unfinished uploads. Files older than a day are deleted on the way, whoever they belong to. */
export async function keptFiles(userId: string, now = Date.now()): Promise<KeptFile[]> {
  const all = (await run<KeptFile[]>("readonly", (s) => s.getAll())) ?? [];
  const old = all.filter((f) => now - f.savedAt > KEPT_FOR_MS);
  await Promise.all(old.map((f) => dropFile(f.id)));
  return all.filter((f) => f.userId === userId && !old.includes(f));
}
