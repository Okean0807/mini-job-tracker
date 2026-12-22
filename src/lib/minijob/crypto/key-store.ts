/**
 * IndexedDB storage for non-extractable vault DEKs (opt-in, with auto-lock TTL).
 *
 * Implements docs/security/V1_1_CLOUD_E2E_SPEC.md §2.1:
 * - Database `mjt-keystore-v1`, object store `keys`, key `${userId}:${vaultId}`.
 * - Strictly refuses `CryptoKey` instances with `extractable !== false`.
 * - Enforces TTL (`expiresAt`) on every read and immediately deletes expired records.
 * - Never writes secrets to localStorage or sessionStorage.
 */

export const KEY_STORE_DB_NAME = "mjt-keystore-v1";
export const KEY_STORE_OBJECT_STORE = "keys";
export const KEY_STORE_DB_VERSION = 1;
export const DEFAULT_KEY_TTL_MS = 24 * 60 * 60 * 1000;

interface StoredKeyRecord {
  id: string;
  key: CryptoKey;
  expiresAt: number;
  lastActiveAt: number;
}

export interface KeyStoreDeps {
  idb?: IDBFactory | null;
  now?: () => number;
}

export interface PutKeyInput {
  userId: string;
  vaultId: string;
  key: CryptoKey;
  /** Opt-in flag ("Auf diesem Gerät entsperrt bleiben"). When false, nothing is persisted. */
  optIn: boolean;
  ttlMs?: number | undefined;
}

export interface GetKeyInput {
  userId: string;
  vaultId: string;
  /** Optional sliding TTL refresh on active read. */
  slidingTtlMs?: number;
}

export interface DeleteKeyInput {
  userId: string;
  vaultId: string;
}

function recordId(userId: string, vaultId: string): string {
  if (!userId || !vaultId) {
    throw new Error("keyStore requires non-empty userId and vaultId");
  }
  return `${userId}:${vaultId}`;
}

function resolveIdb(deps?: KeyStoreDeps): IDBFactory | null {
  if (deps && "idb" in deps) return deps.idb ?? null;
  return typeof globalThis.indexedDB !== "undefined" ? globalThis.indexedDB : null;
}

function resolveNow(deps?: KeyStoreDeps): number {
  return deps?.now ? deps.now() : Date.now();
}

function openDb(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = idb.open(KEY_STORE_DB_NAME, KEY_STORE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEY_STORE_OBJECT_STORE)) {
        db.createObjectStore(KEY_STORE_OBJECT_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error("Failed to open keyStore database"));
  });
}

function runTx<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEY_STORE_OBJECT_STORE, mode);
    const store = tx.objectStore(KEY_STORE_OBJECT_STORE);
    const req = action(store);
    let result: T;
    req.onsuccess = () => {
      result = req.result;
    };
    req.onerror = () => reject(new Error("keyStore transaction request failed"));
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(new Error("keyStore transaction failed"));
    tx.onabort = () => reject(new Error("keyStore transaction aborted"));
  });
}

/**
 * Persists a non-extractable DEK in IndexedDB when opt-in is enabled.
 * Returns `false` if opt-in is disabled or IndexedDB is unavailable.
 * Throws if `key.extractable !== false` or `ttlMs <= 0`.
 */
export async function putKey(input: PutKeyInput, deps?: KeyStoreDeps): Promise<boolean> {
  if (!input.optIn) return false;
  if (!input.key || input.key.extractable !== false) {
    throw new Error("keyStore only accepts non-extractable CryptoKey instances");
  }
  const ttlMs = input.ttlMs ?? DEFAULT_KEY_TTL_MS;
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new Error("keyStore requires a positive TTL");
  }
  const idb = resolveIdb(deps);
  if (!idb) return false;

  const now = resolveNow(deps);
  const record: StoredKeyRecord = {
    id: recordId(input.userId, input.vaultId),
    key: input.key,
    expiresAt: now + ttlMs,
    lastActiveAt: now,
  };

  const db = await openDb(idb);
  try {
    await runTx(db, "readwrite", (store) => store.put(record));
    return true;
  } finally {
    db.close();
  }
}

/**
 * Reads a non-extractable DEK from IndexedDB.
 * Immediately deletes and returns `null` if the record is expired or extractable.
 */
export async function getKey(input: GetKeyInput, deps?: KeyStoreDeps): Promise<CryptoKey | null> {
  const idb = resolveIdb(deps);
  if (!idb) return null;

  const id = recordId(input.userId, input.vaultId);
  const now = resolveNow(deps);
  const db = await openDb(idb);
  try {
    const record = (await runTx(db, "readonly", (store) => store.get(id))) as
      StoredKeyRecord | undefined;
    if (!record) return null;

    const expired = !Number.isFinite(record.expiresAt) || now >= record.expiresAt;
    const invalidKey = !record.key || record.key.extractable !== false;
    if (expired || invalidKey) {
      await runTx(db, "readwrite", (store) => store.delete(id));
      return null;
    }

    if (
      input.slidingTtlMs !== undefined &&
      Number.isFinite(input.slidingTtlMs) &&
      input.slidingTtlMs > 0
    ) {
      const refreshed: StoredKeyRecord = {
        ...record,
        expiresAt: now + input.slidingTtlMs,
        lastActiveAt: now,
      };
      await runTx(db, "readwrite", (store) => store.put(refreshed));
    }

    return record.key;
  } finally {
    db.close();
  }
}

/** Removes a single `(userId, vaultId)` key record from IndexedDB. */
export async function deleteKey(input: DeleteKeyInput, deps?: KeyStoreDeps): Promise<void> {
  const idb = resolveIdb(deps);
  if (!idb) return;

  const id = recordId(input.userId, input.vaultId);
  const db = await openDb(idb);
  try {
    await runTx(db, "readwrite", (store) => store.delete(id));
  } finally {
    db.close();
  }
}

/** Removes all cached keys from IndexedDB (e.g. sign-out, lock, or consent withdrawal). */
export async function clearAllKeys(deps?: KeyStoreDeps): Promise<void> {
  const idb = resolveIdb(deps);
  if (!idb) return;

  const db = await openDb(idb);
  try {
    await runTx(db, "readwrite", (store) => store.clear());
  } finally {
    db.close();
  }
}
