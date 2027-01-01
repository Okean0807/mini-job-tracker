/**
 * T-45 integration tests: Art. 9 DSGVO consent + E2E encrypted cloud sync in `cloud.ts`.
 * Runs with `setFeatureOverridesForTest({ cloud: true })` and simulated server-side
 * `user_cloud_consent` + `enforce_backups_consent()` (SQLSTATE 42501) + `backups` CAS double.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SnapshotsDouble } from "../../test-utils/snapshots-double";
import { setFeatureOverridesForTest } from "./feature-flags";
import {
  isEncryptedEnvelopeV1,
  RollbackDetectedError,
  setKdfIterationsForTest,
} from "./crypto/envelope";
import type { AppData } from "./types";

/* ---------- Simulated Server State ---------- */

type RemoteRow = { payload: unknown; updated_at: string } | null;
type ConsentRow = {
  user_id: string;
  status: "granted" | "withdrawn";
  consent_epoch: number;
  policy_version: string;
  policy_text_sha256: string;
  locale: string;
} | null;

const server = {
  remote: null as RemoteRow,
  consent: null as ConsentRow,
  failVerifyReadOnce: false,
  writes: 0,
};

let session: { user: { id: string } } | null = null;
let authCallback: ((event: string, s: unknown) => void) | null = null;

function createMemoryIdb() {
  const stores = new Map<string, Map<string, unknown>>();
  function makeReq<T>(fn: () => T): IDBRequest<T> {
    const req = {
      result: undefined as unknown as T,
      error: null,
      onsuccess: null as ((this: IDBRequest<T>, ev: Event) => unknown) | null,
      onerror: null as ((this: IDBRequest<T>, ev: Event) => unknown) | null,
    } as unknown as IDBRequest<T>;
    queueMicrotask(() => {
      try {
        (req as { result: T }).result = fn();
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
        objectStoreNames: { contains: () => !needsUpgrade },
        createObjectStore: () => ({}),
        close: () => {},
        transaction: () => {
          const tx = {
            oncomplete: null as ((this: IDBTransaction, ev: Event) => unknown) | null,
            onerror: null,
            onabort: null,
            objectStore: () => ({
              put: (val: { id: string }) => {
                const req = makeReq(() => {
                  storeMap.set(val.id, val);
                  return val.id;
                });
                queueMicrotask(() =>
                  queueMicrotask(() => tx.oncomplete?.call(tx as never, new Event("complete"))),
                );
                return req;
              },
              get: (id: string) => {
                const req = makeReq(() => storeMap.get(id));
                queueMicrotask(() =>
                  queueMicrotask(() => tx.oncomplete?.call(tx as never, new Event("complete"))),
                );
                return req;
              },
              delete: (id: string) => {
                const req = makeReq(() => {
                  storeMap.delete(id);
                  return undefined;
                });
                queueMicrotask(() =>
                  queueMicrotask(() => tx.oncomplete?.call(tx as never, new Event("complete"))),
                );
                return req;
              },
              clear: () => {
                const req = makeReq(() => {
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
        onerror: null,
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

vi.mock("@/integrations/supabase/client", async () => {
  const { makeBackupsTable } = await import("../../test-utils/backups-double");
  const { makeSnapshotsTable } = await import("../../test-utils/snapshots-double");
  const snapshots: SnapshotsDouble = {
    rows: [],
    failInsert: null,
    failSelect: null,
    selects: 0,
  };
  return {
    supabase: {
      rpc: async (fn: string, params?: Record<string, unknown>) => {
        if (!session) return { data: null, error: { code: "42501", message: "not authenticated" } };
        if (fn === "grant_cloud_consent") {
          const prevEpoch = server.consent?.consent_epoch ?? 0;
          const nextEpoch =
            server.consent?.status === "withdrawn" ? prevEpoch + 1 : Math.max(prevEpoch, 1);
          server.consent = {
            user_id: session.user.id,
            status: "granted",
            consent_epoch: nextEpoch,
            policy_version: String(params?.["p_policy_version"] ?? ""),
            policy_text_sha256: String(params?.["p_policy_text_sha256"] ?? ""),
            locale: String(params?.["p_locale"] ?? "de"),
          };
          return { data: [{ status: "granted", consent_epoch: nextEpoch }], error: null };
        }
        if (fn === "withdraw_cloud_consent") {
          const nextEpoch = (server.consent?.consent_epoch ?? 0) + 1;
          if (server.consent) {
            server.consent = { ...server.consent, status: "withdrawn", consent_epoch: nextEpoch };
          }
          if (!server.failVerifyReadOnce) {
            server.remote = null;
            snapshots.rows = [];
          }
          return { data: [{ status: "withdrawn", consent_epoch: nextEpoch }], error: null };
        }
        return { data: null, error: { message: `unknown rpc ${fn}` } };
      },
      from: (table: string) => {
        if (table === "user_cloud_consent") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: server.consent, error: null }),
              }),
            }),
          };
        }
        if (table === "backup_snapshots") return makeSnapshotsTable(snapshots);
        const checkConsentTrigger = (payload: unknown) => {
          const p = payload as { consent_epoch?: unknown } | null;
          const epoch = typeof p?.consent_epoch === "number" ? p.consent_epoch : null;
          if (
            !server.consent ||
            server.consent.status !== "granted" ||
            epoch !== server.consent.consent_epoch
          ) {
            return {
              data: null,
              error: { code: "42501", message: "cloud consent revoked or stale epoch" },
            };
          }
          return null;
        };
        const base = makeBackupsTable({
          read: () => server.remote,
          write: (_uid, row) => {
            server.remote = row;
          },
          onWrite: async () => {
            server.writes += 1;
            return null;
          },
        });
        return {
          ...base,
          insert: (row: { user_id: string; payload: unknown; updated_at: string }) => ({
            select: async () => {
              const blocked = checkConsentTrigger(row.payload);
              if (blocked) return blocked;
              return await base.insert(row).select();
            },
          }),
          update: (row: { payload: unknown; updated_at: string }) => ({
            eq: (c1: string, uid: string) => ({
              eq: (c2: string, observed: string) => ({
                select: async () => {
                  const blocked = checkConsentTrigger(row.payload);
                  if (blocked) return blocked;
                  return await base.update(row).eq(c1, uid).eq(c2, observed).select();
                },
              }),
            }),
          }),
          delete: () => ({
            eq: async () => {
              server.remote = null;
              return { error: null };
            },
          }),
        };
      },
      auth: {
        getSession: async () => ({ data: { session } }),
        onAuthStateChange: (cb: (event: string, s: unknown) => void) => {
          authCallback = cb;
          return { data: { subscription: { unsubscribe() {} } } };
        },
      },
    },
  };
});

let local: AppData;
let changeHook: ((data: AppData) => void) | null = null;

vi.mock("./store", async () => {
  const actual = await vi.importActual<typeof import("./store")>("./store");
  return {
    ...actual,
    getData: () => local,
    onDataChange: (cb: (data: AppData) => void) => {
      changeHook = cb;
    },
    replaceAll: (data: AppData) => {
      local = data;
      changeHook?.(data);
    },
  };
});

vi.mock("./notify", () => ({ markBackup: vi.fn() }));

function makeData(shifts: number, note = "Arbeit", withJob = shifts > 0): AppData {
  return {
    shifts: Array.from({ length: shifts }, (_, i) => ({
      id: `s${i}`,
      date: `2026-12-0${(i % 9) + 1}`,
      note,
    })),
    jobs: withJob ? [{ id: "j1", name: "Café", rate: 13.5 }] : [],
    customers: [],
    projects: [],
    payments: [],
    goals: [],
    orders: [],
    settings: { autoBackup: true, onboarded: true, language: "de" },
    timer: null,
  } as unknown as AppData;
}

async function settle() {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}

async function loadCloud(idb: ReturnType<typeof createMemoryIdb>) {
  vi.resetModules();
  const envMod = await import("./crypto/envelope");
  envMod.setKdfIterationsForTest(1_000);
  const mod = await import("./cloud");
  mod.setKeyStoreDepsForTest({ idb: idb.factory });
  mod.setCloudE2EOverrideForTest(true);
  return mod;
}

const PASS = "Mein-Tresor-Passwort-2026!";

beforeEach(() => {
  setFeatureOverridesForTest({ cloud: true });
  setKdfIterationsForTest(1_000);
  server.remote = null;
  server.consent = null;
  server.failVerifyReadOnce = false;
  server.writes = 0;
  session = { user: { id: "11111111-1111-4111-8111-111111111111" } };
  authCallback = null;
  changeHook = null;
  local = makeData(2);
  window.localStorage.clear();
  Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
});

afterEach(() => {
  setKdfIterationsForTest(null);
  setFeatureOverridesForTest({});
});

describe("T-45 E2E + Art. 9 DSGVO cloud integration", () => {
  it("full cycle: Art. 9 consent -> create vault -> encrypted push -> second device locked -> unlock via passphrase & recovery key", async () => {
    const idbA = createMemoryIdb();
    const deviceA = await loadCloud(idbA);
    deviceA.initCloudSync();
    await settle();

    // Without Art. 9 consent, nothing is written to the server
    expect(server.remote).toBeNull();
    expect(deviceA.getCloudConsentStatus()).toBe("not_asked");

    // 1. Grant Art. 9 consent
    const { consentEpoch } = await deviceA.grantCloudConsent({
      policyText: "Ende-zu-Ende-verschlüsselt, wir können deine Daten nicht lesen.",
      locale: "de",
    });
    expect(consentEpoch).toBe(1);
    expect(server.consent?.status).toBe("granted");
    expect(server.consent?.policy_text_sha256).toMatch(/^[0-9a-f]{64}$/);

    // 2. Setup vault & push encrypted backup
    const { vaultId, recoveryKey } = await deviceA.setupCloudVault({
      passphrase: PASS,
      optIn: true,
      ttlMs: 60_000,
    });
    expect(idbA.size()).toBe(1);

    await deviceA.backupNow();
    expect(server.remote).not.toBeNull();
    expect(isEncryptedEnvelopeV1(server.remote!.payload)).toBe(true);
    expect(JSON.stringify(server.remote!.payload)).not.toContain("Café");

    // 3. Second device: fresh localStorage & empty IndexedDB -> lands in "locked", local data untouched
    const idbB = createMemoryIdb();
    window.localStorage.clear();
    local = makeData(0);
    const deviceB = await loadCloud(idbB);
    deviceB.initCloudSync();
    await settle();

    await deviceB.grantCloudConsent({
      policyText: "Ende-zu-Ende-verschlüsselt, wir können deine Daten nicht lesen.",
      locale: "de",
    });
    await expect(deviceB.restoreNow()).rejects.toThrow(/locked/i);
    expect(deviceB.getSyncState().status).toBe("locked");
    expect(deviceB.getSyncState().vaultId).toBe(vaultId);
    expect(local.shifts).toHaveLength(0);

    // 4. Unlock on second device with passphrase -> decrypts & restores 2 shifts
    await deviceB.unlockCloudVault({ passphrase: PASS, optIn: false });
    expect(deviceB.getSyncState().vaultUnlocked).toBe(true);
    expect(local.shifts).toHaveLength(2);

    // 5. Lock vault & unlock via Recovery Key
    await deviceB.lockVault();
    expect(deviceB.getSyncState().status).toBe("locked");
    await deviceB.unlockCloudVault({ recoveryKey, optIn: true, ttlMs: 60_000 });
    expect(deviceB.getSyncState().vaultUnlocked).toBe(true);
    expect(idbB.size()).toBe(1);
  });

  it("Neuladen ohne gespeicherten Schlüssel: Einwilligung bleibt bekannt, Tresor gilt als gesperrt", async () => {
    const first = await loadCloud(createMemoryIdb());
    first.initCloudSync();
    await settle();
    await first.grantCloudConsent({ policyText: "consent-text", locale: "de" });
    const { vaultId } = await first.setupCloudVault({ passphrase: PASS, optIn: false });
    await first.backupNow();

    const reloaded = await loadCloud(createMemoryIdb());
    reloaded.initCloudSync();
    expect(reloaded.getSyncState()).toMatchObject({ consentStatus: "granted", vaultId });
    await vi.waitFor(() =>
      expect(reloaded.getSyncState()).toMatchObject({
        status: "locked",
        signedIn: true,
        consentStatus: "granted",
        vaultUnlocked: false,
      }),
    );
  });

  it("two-device withdrawal: Device B offline -> Device A withdraws -> Device B gets 42501, stops sync, wipes keyStore, no data resurrection", async () => {
    const idbB = createMemoryIdb();
    const deviceB = await loadCloud(idbB);
    deviceB.initCloudSync();
    await settle();

    await deviceB.grantCloudConsent({ policyText: "consent-text", locale: "de" });
    await deviceB.setupCloudVault({ passphrase: PASS, optIn: true, ttlMs: 60_000 });
    await deviceB.backupNow();
    expect(server.remote).not.toBeNull();
    expect(idbB.size()).toBe(1);

    // Simulate Device A withdrawing consent on server while Device B was offline
    server.consent = { ...server.consent!, status: "withdrawn", consent_epoch: 2 };
    server.remote = null;

    // Device B returns online and attempts to push local changes -> trigger rejects with 42501
    local = makeData(3, "OfflineEdit");
    await expect(deviceB.backupNow()).rejects.toThrow(/widerrufen|withdrawn|revoked/i);

    // Device B stopped sync, wiped keyStore, updated consentStatus to withdrawn, and did NOT resurrect server data
    expect(server.remote).toBeNull();
    expect(idbB.size()).toBe(0);
    expect(deviceB.getCloudConsentStatus()).toBe("withdrawn");
    expect(deviceB.getSyncState().vaultUnlocked).toBe(false);
    // Local data on Device B remains intact
    expect(local.shifts).toHaveLength(3);
  });

  it("withdrawal verification read failure transitions to deletion_failed and succeeds on retry", async () => {
    const idb = createMemoryIdb();
    const mod = await loadCloud(idb);
    mod.initCloudSync();
    await settle();

    await mod.grantCloudConsent({ policyText: "consent-text", locale: "de" });
    await mod.setupCloudVault({ passphrase: PASS, optIn: true, ttlMs: 60_000 });
    await mod.backupNow();

    // First withdrawal: server fails to remove backup -> verification read catches it -> deletion_failed
    server.failVerifyReadOnce = true;
    await expect(mod.withdrawCloudConsent()).rejects.toThrow();
    expect(mod.getCloudConsentStatus()).toBe("deletion_failed");

    // Retry succeeds -> verification read returns null -> withdrawn + keyStore wiped + local untouched
    server.failVerifyReadOnce = false;
    await mod.withdrawCloudConsent();
    expect(mod.getCloudConsentStatus()).toBe("withdrawn");
    expect(server.remote).toBeNull();
    expect(idb.size()).toBe(0);
    expect(local.shifts).toHaveLength(2);
  });

  it("detects rollback (remote.rev < lastKnownRev) and resolves CAS conflict after decrypting both versions", async () => {
    const idb = createMemoryIdb();
    const mod = await loadCloud(idb);
    mod.initCloudSync();
    await settle();

    await mod.grantCloudConsent({ policyText: "consent-text", locale: "de" });
    await mod.setupCloudVault({ passphrase: PASS, optIn: false });

    // Push rev=1 and rev=2
    await mod.backupNow();
    const envRev1 = structuredClone(server.remote!);

    local = makeData(3, "Rev2");
    await mod.backupNow();
    const envRev2 = structuredClone(server.remote!);
    expect((envRev2.payload as { rev: number }).rev).toBe(2);

    // Rollback attack: server replays envRev1 (rev=1 < lastKnownRev=2)
    server.remote = envRev1;
    const rbErr = await mod.restoreNow().catch((e: unknown) => e);
    expect(rbErr).toBeInstanceOf(Error);
    expect((rbErr as Error).name).toBe("RollbackDetectedError");
    // Local data was NOT overwritten by rolled-back version
    expect(local.shifts).toHaveLength(3);

    // CAS conflict: remote has newer timestamp & different content (rev=2), local has rev=2 baseline cleared
    server.remote = {
      payload: envRev2.payload,
      updated_at: new Date(Date.parse(envRev2.updated_at) + 60_000).toISOString(),
    };
    local = makeData(4, "LocalConflictEdit");
    await expect(mod.backupNow()).rejects.toThrow();
    expect(mod.getSyncState().status).toBe("conflict");

    // User resolves conflict keeping local -> encrypts with rev=3 and writes via CAS
    await mod.resolveConflict("local");
    expect(mod.getSyncState().status).toBe("synced");
    expect((server.remote!.payload as { rev: number }).rev).toBe(3);
  });

  it("migrates legacy plaintext backup to encrypted envelope v:1 after Art. 9 consent & vault setup", async () => {
    const legacyRemote = makeData(5, "LegacyPlaintextShift");
    server.remote = {
      payload: legacyRemote,
      updated_at: "2026-12-01T10:00:00.000Z",
    };
    local = makeData(0);

    const idb = createMemoryIdb();
    const mod = await loadCloud(idb);
    mod.initCloudSync();
    await settle();

    await mod.grantCloudConsent({ policyText: "consent-text", locale: "de" });
    await mod.setupCloudVault({ passphrase: PASS, optIn: false });

    // Trigger backup/sync -> migrates legacy plaintext backup to encrypted v:1
    await mod.restoreNow();
    expect(local.shifts).toHaveLength(5);
    await mod.backupNow();

    expect(isEncryptedEnvelopeV1(server.remote!.payload)).toBe(true);
    expect(JSON.stringify(server.remote!.payload)).not.toContain("LegacyPlaintextShift");
    expect((server.remote!.payload as { rev: number }).rev).toBe(1);
  });

  it("clears DEK from memory and keyStore on SIGNED_OUT", async () => {
    const idb = createMemoryIdb();
    const mod = await loadCloud(idb);
    mod.initCloudSync();
    await settle();

    await mod.grantCloudConsent({ policyText: "consent-text", locale: "de" });
    await mod.setupCloudVault({ passphrase: PASS, optIn: true, ttlMs: 60_000 });
    expect(idb.size()).toBe(1);
    expect(mod.getSyncState().vaultUnlocked).toBe(true);

    authCallback?.("SIGNED_OUT", null);
    await settle();
    expect(mod.getSyncState().vaultUnlocked).toBe(false);
    expect(idb.size()).toBe(0);
  });

  /** Stand eines anderen Geräts: Einwilligung und v:1-Umschlag liegen auf dem Server. */
  async function seedEncryptedCloud() {
    const other = await loadCloud(createMemoryIdb());
    other.initCloudSync();
    await settle();
    await other.grantCloudConsent({ policyText: "consent-text", locale: "de" });
    const { vaultId } = await other.setupCloudVault({ passphrase: PASS, optIn: false });
    await other.backupNow();
    window.localStorage.clear();
    local = makeData(0);
    return vaultId;
  }

  async function freshBrowser() {
    const mod = await loadCloud(createMemoryIdb());
    const vault = await import("./vault-state");
    mod.initCloudSync();
    return { mod, vault };
  }

  it("T-63: leerer Browser + Tresor in der Cloud → „Entsperren“, falsches Passwort klar benannt, richtiges lädt die Daten", async () => {
    const vaultId = await seedEncryptedCloud();
    const writes = server.writes;
    const { mod, vault } = await freshBrowser();

    await vi.waitFor(() => expect(mod.getSyncState().status).toBe("locked"));
    expect(mod.getSyncState()).toMatchObject({
      consentStatus: "granted",
      vaultId,
      cloudVault: "encrypted",
      vaultUnlocked: false,
    });
    expect(vault.vaultSetupNeeded(mod.getSyncState())).toBe(false);

    const wrong = await mod
      .unlockCloudVault({ passphrase: "Falsches-Passwort-2026", optIn: false })
      .catch((e: unknown) => e);
    expect(vault.vaultErrorKey(wrong)).toBe("cloud.vault.invalidPassphrase");
    expect(mod.getSyncState().vaultUnlocked).toBe(false);

    await mod.unlockCloudVault({ passphrase: PASS, optIn: false });
    expect(mod.getSyncState()).toMatchObject({ status: "synced", vaultUnlocked: true });
    expect(local.shifts).toHaveLength(2);
    expect(server.writes).toBe(writes);
  });

  it("T-63: ein vorhandener Tresor wird nie durch einen zweiten ersetzt", async () => {
    const vaultId = await seedEncryptedCloud();
    const { mod } = await freshBrowser();
    await vi.waitFor(() => expect(mod.getSyncState().status).toBe("locked"));
    const before = structuredClone(server.remote);
    await expect(
      mod.setupCloudVault({ passphrase: "Ganz-Neues-Passwort-1", optIn: false }),
    ).rejects.toMatchObject({ name: "CloudVaultExistsError" });
    expect(server.remote).toEqual(before);
    expect(mod.getSyncState()).toMatchObject({ vaultId, vaultUnlocked: false });
    await expect(mod.probeCloudVault()).resolves.toBe("unlock");
  });

  it("T-63: abweichende Textfassung oder lokaler Widerruf → Einwilligung wird nicht übernommen", async () => {
    await seedEncryptedCloud();
    server.consent = { ...server.consent!, policy_version: "andere-fassung" };
    const { mod } = await freshBrowser();
    await settle();
    expect(mod.getCloudConsentStatus()).toBe("not_asked");
    expect(mod.getSyncState().status).toBe("idle");
  });

  it("T-63: abgelaufene Sitzung ist kein „Tresor fehlt“", async () => {
    await seedEncryptedCloud();
    const { mod, vault } = await freshBrowser();
    await vi.waitFor(() => expect(mod.getSyncState().status).toBe("locked"));
    session = null;
    const error = await mod
      .unlockCloudVault({ passphrase: PASS, optIn: false })
      .catch((e: unknown) => e);
    expect(vault.vaultErrorKey(error)).toBe("cloud.vault.sessionError");
    expect(mod.getSyncState().cloudVault).toBe("encrypted");
  });

  /** Tatsächlicher Zustand in Production: Einwilligung erteilt, Cloud-Zeile noch Klartext (vor v1.1). */
  async function plaintextCloud(shifts: number) {
    const seed = await loadCloud(createMemoryIdb());
    seed.initCloudSync();
    await settle();
    await seed.grantCloudConsent({ policyText: "consent-text", locale: "de" });
    window.localStorage.clear();
    server.remote = {
      payload: makeData(shifts, "AlteKlartextSchicht"),
      updated_at: "2026-12-15T10:00:00.000Z",
    };
  }

  it("T-63: Klartext-Kopie ohne Tresor → „Einrichten“; Entsperren meldet „kein Tresor“; Einrichten verschlüsselt sofort", async () => {
    await plaintextCloud(5);
    local = makeData(0);
    const { mod, vault } = await freshBrowser();
    await vi.waitFor(() => expect(mod.getSyncState().status).toBe("locked"));
    expect(mod.getSyncState()).toMatchObject({
      vaultId: null,
      cloudVault: "none",
      pendingPlaintextMigration: true,
    });
    expect(vault.vaultSetupNeeded(mod.getSyncState())).toBe(true);

    const error = await mod
      .unlockCloudVault({ passphrase: PASS, optIn: false })
      .catch((e: unknown) => e);
    expect(vault.vaultErrorKey(error)).toBe("cloud.vault.missingError");

    await mod.setupCloudVault({ passphrase: PASS, optIn: false });
    await mod.backupNow();
    expect(local.shifts).toHaveLength(5);
    expect(isEncryptedEnvelopeV1(server.remote!.payload)).toBe(true);
    expect(JSON.stringify(server.remote!.payload)).not.toContain("AlteKlartextSchicht");
    expect(mod.getSyncState()).toMatchObject({
      status: "synced",
      cloudVault: "encrypted",
      pendingPlaintextMigration: false,
    });
  });

  it.each(["local", "cloud"] as const)(
    "T-63: Klartext-Kopie und andere lokale Schichten → Konflikt statt Überschreiben, Wahl „%s“ verschlüsselt",
    async (keep) => {
      await plaintextCloud(5);
      local = makeData(2, "LokaleSchicht");
      const { mod } = await freshBrowser();
      await vi.waitFor(() => expect(mod.getSyncState().status).toBe("locked"));
      const before = structuredClone(server.remote);
      await mod.setupCloudVault({ passphrase: PASS, optIn: false });
      await expect(mod.backupNow()).rejects.toMatchObject({ name: "CasStaleError" });
      expect(server.remote).toEqual(before);
      expect(mod.getSyncState().status).toBe("conflict");

      await mod.resolveConflict(keep);
      expect(local.shifts).toHaveLength(keep === "local" ? 2 : 5);
      expect(isEncryptedEnvelopeV1(server.remote!.payload)).toBe(true);
      expect(mod.getSyncState().status).toBe("synced");
    },
  );
});
