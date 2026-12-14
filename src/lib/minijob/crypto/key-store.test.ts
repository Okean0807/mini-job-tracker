import { describe, expect, it } from "vitest";

import { clearAllKeys, deleteKey, getKey, putKey } from "./key-store";

/** Minimal in-memory IDBFactory fake for deterministic unit testing in happy-dom. */
function createMemoryIdb() {
  const stores = new Map<string, Map<string, unknown>>();

  function makeRequest<T>(executor: () => T): IDBRequest<T> {
    const req = {
      result: undefined as unknown as T,
      error: null,
      onsuccess: null as ((this: IDBRequest<T>, ev: Event) => unknown) | null,
      onerror: null as ((this: IDBRequest<T>, ev: Event) => unknown) | null,
    } as unknown as IDBRequest<T>;
    queueMicrotask(() => {
      try {
        (req as { result: T }).result = executor();
        req.onsuccess?.call(req, new Event("success"));
      } catch (err) {
        (req as { error: unknown }).error = err;
        req.onerror?.call(req, new Event("error"));
      }
    });
    return req;
  }

  const factory = {
    open(name: string): IDBOpenDBRequest {
      let map = stores.get(name);
      const needsUpgrade = !map;
      if (!map) {
        map = new Map<string, unknown>();
        stores.set(name, map);
      }
      const storeMap = map;

      const db = {
        objectStoreNames: {
          contains: () => !needsUpgrade,
        },
        createObjectStore: () => ({}),
        close: () => {},
        transaction: () => {
          const tx = {
            oncomplete: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
            onerror: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
            onabort: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
            objectStore: () => ({
              put: (value: { id: string }) => {
                const req = makeRequest(() => {
                  storeMap.set(value.id, value);
                  return value.id;
                });
                queueMicrotask(() =>
                  queueMicrotask(() => tx.oncomplete?.call(tx as never, new Event("complete"))),
                );
                return req;
              },
              get: (id: string) => {
                const req = makeRequest(() => storeMap.get(id));
                queueMicrotask(() =>
                  queueMicrotask(() => tx.oncomplete?.call(tx as never, new Event("complete"))),
                );
                return req;
              },
              delete: (id: string) => {
                const req = makeRequest(() => {
                  storeMap.delete(id);
                  return undefined;
                });
                queueMicrotask(() =>
                  queueMicrotask(() => tx.oncomplete?.call(tx as never, new Event("complete"))),
                );
                return req;
              },
              clear: () => {
                const req = makeRequest(() => {
                  storeMap.clear();
                  return undefined;
                });
                queueMicrotask(() =>
                  queueMicrotask(() => tx.oncomplete?.call(tx as never, new Event("complete"))),
                );
                return req;
              },
            }),
          };
          return tx;
        },
      } as unknown as IDBDatabase;

      const openReq = {
        result: db,
        error: null,
        onupgradeneeded: null as
          ((this: IDBOpenDBRequest, ev: IDBVersionChangeEvent) => unknown) | null,
        onsuccess: null as ((this: IDBOpenDBRequest, ev: Event) => unknown) | null,
        onerror: null as ((this: IDBOpenDBRequest, ev: Event) => unknown) | null,
      } as unknown as IDBOpenDBRequest;

      queueMicrotask(() => {
        if (needsUpgrade) {
          openReq.onupgradeneeded?.call(
            openReq,
            new Event("upgradeneeded") as IDBVersionChangeEvent,
          );
        }
        openReq.onsuccess?.call(openReq, new Event("success"));
      });
      return openReq;
    },
  } as unknown as IDBFactory;

  return {
    factory,
    size: () => {
      let total = 0;
      for (const m of stores.values()) total += m.size;
      return total;
    },
  };
}

async function generateDek(extractable: boolean): Promise<CryptoKey> {
  return await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, extractable, [
    "encrypt",
    "decrypt",
  ]);
}

describe("keyStore (IndexedDB, non-extractable DEK, TTL)", () => {
  it("refuses extractable CryptoKey instances and stores nothing", async () => {
    const idb = createMemoryIdb();
    const extractableKey = await generateDek(true);

    await expect(
      putKey(
        { userId: "u1", vaultId: "v1", key: extractableKey, optIn: true, ttlMs: 60_000 },
        { idb: idb.factory },
      ),
    ).rejects.toThrow(/non-extractable/i);
    expect(idb.size()).toBe(0);
  });

  it("does not persist when optIn is false", async () => {
    const idb = createMemoryIdb();
    const key = await generateDek(false);

    const saved = await putKey(
      { userId: "u1", vaultId: "v1", key, optIn: false, ttlMs: 60_000 },
      { idb: idb.factory },
    );
    expect(saved).toBe(false);
    expect(idb.size()).toBe(0);
    expect(await getKey({ userId: "u1", vaultId: "v1" }, { idb: idb.factory })).toBeNull();
  });

  it("persists non-extractable key, returns it before TTL, and deletes immediately once expired", async () => {
    const idb = createMemoryIdb();
    const key = await generateDek(false);
    let clock = 1_000_000;
    const deps = { idb: idb.factory, now: () => clock };

    const saved = await putKey(
      { userId: "u1", vaultId: "v1", key, optIn: true, ttlMs: 10_000 },
      deps,
    );
    expect(saved).toBe(true);
    expect(idb.size()).toBe(1);

    clock = 1_005_000;
    const loaded = await getKey({ userId: "u1", vaultId: "v1" }, deps);
    expect(loaded).toBe(key);
    expect(loaded?.extractable).toBe(false);

    // Advance clock to expiry boundary -> returns null and purges record from IndexedDB
    clock = 1_010_000;
    const expired = await getKey({ userId: "u1", vaultId: "v1" }, deps);
    expect(expired).toBeNull();
    expect(idb.size()).toBe(0);
  });

  it("supports deleteKey for a single vault and clearAllKeys for full wipe", async () => {
    const idb = createMemoryIdb();
    const keyA = await generateDek(false);
    const keyB = await generateDek(false);
    const deps = { idb: idb.factory, now: () => 500 };

    await putKey({ userId: "u1", vaultId: "v1", key: keyA, optIn: true, ttlMs: 60_000 }, deps);
    await putKey({ userId: "u2", vaultId: "v2", key: keyB, optIn: true, ttlMs: 60_000 }, deps);
    expect(idb.size()).toBe(2);

    await deleteKey({ userId: "u1", vaultId: "v1" }, deps);
    expect(await getKey({ userId: "u1", vaultId: "v1" }, deps)).toBeNull();
    expect(await getKey({ userId: "u2", vaultId: "v2" }, deps)).toBe(keyB);

    await clearAllKeys(deps);
    expect(idb.size()).toBe(0);
    expect(await getKey({ userId: "u2", vaultId: "v2" }, deps)).toBeNull();
  });
});
