/** v1.2 (T-48): Backup-Verlauf – Anlegen, Vorschau, Wiederherstellen, Widerruf. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SnapshotsDouble } from "../../test-utils/snapshots-double";
import { setFeatureOverridesForTest } from "./feature-flags";
import type { AppData } from "./types";

const PASS = "Mein-Tresor-Passwort-2026!";
const HOUR = 60 * 60 * 1000;

const server = {
  remote: null as { payload: unknown; updated_at: string } | null,
  consent: null as { status: string; consent_epoch: number } | null,
  keepSnapshotsOnWithdraw: false,
};
const history: SnapshotsDouble = { rows: [], failInsert: null, failSelect: null, selects: 0 };

vi.mock("@/integrations/supabase/client", async () => {
  const { makeBackupsTable } = await import("../../test-utils/backups-double");
  const { makeSnapshotsTable } = await import("../../test-utils/snapshots-double");
  const session = { user: { id: "11111111-1111-4111-8111-111111111111" } };
  return {
    supabase: {
      rpc: async (fn: string) => {
        const epoch = server.consent?.consent_epoch ?? 0;
        if (fn === "grant_cloud_consent") {
          server.consent = { status: "granted", consent_epoch: Math.max(epoch, 1) };
        } else {
          server.consent = { status: "withdrawn", consent_epoch: epoch + 1 };
          server.remote = null;
          if (!server.keepSnapshotsOnWithdraw) history.rows = [];
        }
        return { data: [server.consent], error: null };
      },
      from: (table: string) => {
        if (table === "backup_snapshots") return makeSnapshotsTable(history);
        if (table === "user_cloud_consent") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: server.consent, error: null }) }),
            }),
          };
        }
        return {
          ...makeBackupsTable({
            read: () => server.remote,
            write: (_uid, row) => {
              server.remote = row;
            },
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
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
    },
  };
});

let local: AppData;
let changeHook: ((data: AppData) => void) | null = null;

vi.mock("./store", async () => ({
  ...(await vi.importActual<typeof import("./store")>("./store")),
  getData: () => local,
  onDataChange: (cb: (data: AppData) => void) => {
    changeHook = cb;
  },
  replaceAll: (data: AppData) => {
    local = data;
    changeHook?.(data);
  },
}));
vi.mock("./notify", () => ({ markBackup: vi.fn() }));

function makeData(shifts: number, note = "Arbeit"): AppData {
  return {
    shifts: Array.from({ length: shifts }, (_, i) => ({
      id: `s${i}`,
      date: `2026-12-0${i + 1}`,
      note,
    })),
    jobs: shifts > 0 ? [{ id: "j1", name: "Café", rate: 13.5 }] : [],
    customers: [],
    projects: [],
    payments: [],
    goals: [],
    orders: [],
    settings: { autoBackup: true, onboarded: true, language: "de" },
    timer: null,
  } as unknown as AppData;
}

async function setup() {
  vi.resetModules();
  (await import("./crypto/envelope")).setKdfIterationsForTest(1_000);
  const cloud = await import("./cloud");
  const snapshots = await import("./cloud-snapshots");
  cloud.setCloudE2EOverrideForTest(true);
  cloud.initCloudSync();
  await vi.waitFor(() => expect(cloud.getSyncState().signedIn).toBe(true));
  await cloud.grantCloudConsent({ policyText: "consent-text", locale: "de" });
  await cloud.setupCloudVault({ passphrase: PASS, optIn: false });
  return { cloud, snapshots };
}

const reasons = () => history.rows.map((r) => r.reason);
const remoteRev = () => (server.remote?.payload as { rev: number }).rev;
const nameOf = (error: unknown) => (error as Error).name;

/** Lokale Änderung → entprellter Auto-Sync (2,5 s) → Hintergrundversion. */
async function autoBackup(data: AppData) {
  const before = remoteRev();
  // `decideSync` compares milliseconds: an edit in the very same ms as the last sync is no change.
  await new Promise((resolve) => setTimeout(resolve, 5));
  local = data;
  changeHook?.(data);
  await vi.waitFor(() => expect(remoteRev()).toBe(before + 1), { timeout: 8_000, interval: 50 });
  await new Promise((resolve) => setTimeout(resolve, 50));
}

beforeEach(() => {
  setFeatureOverridesForTest({ cloud: true });
  Object.assign(server, { remote: null, consent: null, keepSnapshotsOnWithdraw: false });
  Object.assign(history, { rows: [], failInsert: null, failSelect: null, selects: 0 });
  local = makeData(2);
  changeHook = null;
  window.localStorage.clear();
  Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  setFeatureOverridesForTest({});
  vi.restoreAllMocks();
});

describe("creating snapshots", () => {
  it("manual backup stores the written envelope as 'manual', never plaintext", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    expect(history.rows).toHaveLength(1);
    expect(history.rows[0]).toMatchObject({ reason: "manual", source_rev: 1, consent_epoch: 1 });
    expect(history.rows[0]?.payload).toEqual(server.remote?.payload);
    expect(JSON.stringify(history.rows)).not.toContain("Arbeit");
  });

  it("a failing snapshot does not fail the backup itself", async () => {
    const { cloud } = await setup();
    history.failInsert = { code: "42P01" };
    await expect(cloud.backupNow()).resolves.toBeUndefined();
    expect(cloud.getSyncState().status).toBe("synced");
    expect(remoteRev()).toBe(1);
    expect(history.rows).toHaveLength(0);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("snapshot"), "42P01");
  });

  it("rejects anything that is not an encrypted envelope", async () => {
    const { cloud } = await setup();
    const error = await cloud
      .createBackupSnapshot(makeData(1) as never, {
        reason: "manual",
        sourceRev: 1,
        consentEpoch: 1,
      })
      .catch((e: unknown) => e);
    expect(nameOf(error)).toBe("EnvelopeCorruptError");
    expect(history.rows).toHaveLength(0);
  });

  it("isAutoSnapshotDue: no snapshot or at least 24 h", async () => {
    const { isAutoSnapshotDue } = await import("./cloud-snapshots");
    const now = Date.now();
    expect(isAutoSnapshotDue(null, now)).toBe(true);
    expect(isAutoSnapshotDue(now - 24 * HOUR + 1, now)).toBe(false);
    expect(isAutoSnapshotDue(now - 24 * HOUR, now)).toBe(true);
  });

  it("auto backup adds 'auto_daily' only when the newest snapshot is 24 h old", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    await autoBackup(makeData(3));
    expect(reasons()).toEqual(["manual"]);

    // 25 Stunden später: lokaler Merker und Serverzeile sind beide älter als 24 h.
    history.rows[0]!.created_at = new Date(Date.now() - 25 * HOUR).toISOString();
    const realNow = Date.now.bind(Date);
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + 25 * HOUR);
    await autoBackup(makeData(4));
    expect(reasons()).toEqual(["auto_daily", "manual"]);
  }, 20_000);

  it("Laden keeps the current local state as 'pre_restore' and works if that fails", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    local = makeData(5, "Nur lokal");
    await cloud.restoreNow();
    expect(local.shifts).toHaveLength(2);
    expect(reasons()).toEqual(["pre_restore", "manual"]);
    const preview = await cloud.previewBackupSnapshot(history.rows[0]!.id);
    expect(preview.entriesCount).toBe(5);

    history.failInsert = { code: "500" };
    local = makeData(4);
    await expect(cloud.restoreNow()).resolves.toBe(true);
    expect(local.shifts).toHaveLength(2);
  });

  it("no 'pre_restore' without local data", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    local = makeData(0);
    await cloud.restoreNow();
    expect(reasons()).toEqual(["manual"]);
  });
});

describe("preview", () => {
  it("decrypts and summarizes without touching local data", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    local = makeData(0);
    const preview = await cloud.previewBackupSnapshot(history.rows[0]!.id);
    expect(preview).toMatchObject({
      jobsCount: 1,
      entriesCount: 2,
      dateRange: { from: "2026-12-01", to: "2026-12-02" },
    });
    expect(preview.appData.shifts).toHaveLength(2);
    expect(local.shifts).toHaveLength(0);
  });

  it("locked vault -> VaultLockedError", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    await cloud.lockVault();
    const id = history.rows[0]!.id;
    expect(nameOf(await cloud.previewBackupSnapshot(id).catch((e: unknown) => e))).toBe(
      "VaultLockedError",
    );
    expect(nameOf(await cloud.restoreBackupSnapshot(id).catch((e: unknown) => e))).toBe(
      "VaultLockedError",
    );
  });

  it("tampered ciphertext or a non-envelope -> EnvelopeCorruptError, nothing replaced", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    const row = history.rows[0]!;
    const envelope = row.payload as { ct: string };
    const flipped = (envelope.ct.startsWith("A") ? "B" : "A") + envelope.ct.slice(1);
    row.payload = { ...envelope, ct: flipped };
    const tampered = await cloud.restoreBackupSnapshot(row.id).catch((e: unknown) => e);
    expect(nameOf(tampered)).toBe("EnvelopeCorruptError");
    row.payload = { shifts: [] };
    const plain = await cloud.previewBackupSnapshot(row.id).catch((e: unknown) => e);
    expect(nameOf(plain)).toBe("EnvelopeCorruptError");
    expect(local.shifts).toHaveLength(2);
    expect(remoteRev()).toBe(1);
  });
});

describe("restore from history", () => {
  it("writes the old state as rev + 1; a later Laden raises no RollbackDetectedError", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    const first = history.rows[0]!.id;
    local = makeData(4, "Neuer");
    await cloud.backupNow();
    expect(remoteRev()).toBe(2);

    local = makeData(5, "Ungesichert");
    await cloud.restoreBackupSnapshot(first);
    expect(local.shifts).toHaveLength(2);
    expect(remoteRev()).toBe(3);
    expect(cloud.getSyncState().status).toBe("synced");
    expect(reasons()).toEqual(["pre_restore", "manual", "manual"]);
    expect((await cloud.previewBackupSnapshot(history.rows[0]!.id)).entriesCount).toBe(5);

    await expect(cloud.restoreNow()).resolves.toBe(true);
    expect(local.shifts).toHaveLength(2);
  });

  it("replaces nothing when the current state cannot be saved first", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    const id = history.rows[0]!.id;
    local = makeData(5);
    history.failInsert = { code: "500" };
    await expect(cloud.restoreBackupSnapshot(id)).rejects.toThrow();
    expect(local.shifts).toHaveLength(5);
    expect(remoteRev()).toBe(1);
  });

  it("stops with a conflict when another device wrote an unseen version", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    const id = history.rows[0]!.id;
    local = makeData(5);
    server.remote = {
      payload: server.remote!.payload,
      updated_at: new Date(Date.now() + 60_000).toISOString(),
    };
    await expect(cloud.restoreBackupSnapshot(id)).rejects.toThrow();
    expect(cloud.getSyncState().status).toBe("conflict");
    expect(local.shifts).toHaveLength(5);
  });
});

describe("list cache and withdrawal", () => {
  it("lists metadata only and reports load errors", async () => {
    const { cloud, snapshots } = await setup();
    await cloud.backupNow();
    await cloud.listBackupSnapshots();
    expect(snapshots.getSnapshotListState()).toMatchObject({ status: "ready" });
    expect(snapshots.getSnapshotListState().items).toHaveLength(1);
    history.failSelect = { code: "500" };
    await expect(cloud.listBackupSnapshots()).rejects.toThrow();
    expect(snapshots.getSnapshotListState()).toEqual({ status: "error", items: [] });
  });

  it("withdrawal clears the cache immediately and blocks further access", async () => {
    const { cloud, snapshots } = await setup();
    await cloud.backupNow();
    await cloud.listBackupSnapshots();
    const running = cloud.withdrawCloudConsent();
    expect(snapshots.getSnapshotListState()).toEqual({ status: "idle", items: [] });
    await running;
    expect(cloud.getCloudConsentStatus()).toBe("withdrawn");
    expect(history.rows).toHaveLength(0);
    expect(nameOf(await cloud.listBackupSnapshots().catch((e: unknown) => e))).toBe(
      "ConsentRequiredError",
    );
  });

  it("a list response arriving after the reset does not refill the cache", async () => {
    const { cloud, snapshots } = await setup();
    await cloud.backupNow();
    const late = cloud.listBackupSnapshots();
    snapshots.resetSnapshotList();
    await expect(late).resolves.toEqual([]);
    expect(snapshots.getSnapshotListState().status).toBe("idle");
  });

  it("history left on the server after withdrawal -> deletion_failed", async () => {
    const { cloud } = await setup();
    await cloud.backupNow();
    server.keepSnapshotsOnWithdraw = true;
    await expect(cloud.withdrawCloudConsent()).rejects.toThrow();
    expect(cloud.getCloudConsentStatus()).toBe("deletion_failed");
  });
});
