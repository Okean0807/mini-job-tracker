/**
 * R6 (T-28): Ein Schreibversuch mit unklarem Ergebnis (`ambiguous`, z. B. Antwort verloren) darf beim nächsten Abgleich nicht
 * als Konflikt mit der EIGENEN Schreibung enden. `cloud.ts` hält dafür einen `PendingWrite` (nur im Speicher) und klärt ihn
 * mit `resolvePendingWrite` gegen den frisch gelesenen Cloud-Stand.
 *
 * „Antwort verloren" wird im Double so nachgebildet: die Schreibung wird ausgeführt, danach wirft die Antwort (`cloud.dropNext`).
 * „Nicht angekommen": der Server lehnt nichts ab, die Anfrage kommt nie an (`cloud.upsertError` ohne Datenbankcode).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { markBackup } from "./notify";
import type { AppData } from "./types";

type Remote = { payload: unknown; updated_at: string } | null;

const cloud = {
  remote: null as Remote,
  upsertError: null as { message: string } | null,
  /** Nächste erfolgreiche Schreibung wird ausgeführt, die Antwort geht verloren (Netzwerkfehler). */
  dropNext: false,
  writeKinds: [] as string[],
  blindUpserts: 0,
};

let authCallback: ((event: string, session: unknown) => void) | null = null;
let session: { user: { id: string } } | null = null;

vi.mock("@/integrations/supabase/client", async () => {
  const { makeBackupsTable } = await import("../../test-utils/backups-double");
  const table = () =>
    makeBackupsTable({
      read: () => cloud.remote,
      write: (_userId, row) => {
        cloud.remote = row;
      },
      onUpsert: () => {
        cloud.blindUpserts += 1;
      },
      onWrite: async (kind) => {
        cloud.writeKinds.push(kind);
        return cloud.upsertError ? { error: cloud.upsertError } : null;
      },
    });
  const lose = async <T>(run: () => Promise<T>): Promise<T> => {
    const result = await run();
    if (cloud.dropNext) {
      cloud.dropNext = false;
      throw new Error("network: response lost");
    }
    return result;
  };
  return {
    supabase: {
      from: () => {
        const t = table();
        return {
          ...t,
          insert: (row: { user_id: string; payload: unknown; updated_at: string }) => ({
            select: () => lose(() => t.insert(row).select()),
          }),
          update: (row: { payload: unknown; updated_at: string }) => ({
            eq: (c1: string, uid: string) => ({
              eq: (c2: string, observed: string) => ({
                select: () => lose(() => t.update(row).eq(c1, uid).eq(c2, observed).select()),
              }),
            }),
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

function makeData(shifts: number): AppData {
  return {
    shifts: Array.from({ length: shifts }, (_, i) => ({ id: `s${i}` })),
    jobs: [],
    customers: [],
    projects: [],
    payments: [],
    goals: [],
    orders: [],
    settings: { autoBackup: true, onboarded: true },
    timer: null,
  } as unknown as AppData;
}

async function loadModule() {
  vi.resetModules();
  return await import("./cloud");
}

async function settle() {
  for (let i = 0; i < 24; i += 1) await Promise.resolve();
}

/** Lokale Änderung → debouncter Auto-Backup-Lauf. */
async function editLocally(shifts: number) {
  await vi.advanceTimersByTimeAsync(1000); // Änderungsmarke strikt nach dem letzten Abgleich (gleiche Millisekunde zählt nicht)
  local = makeData(shifts);
  changeHook?.(local);
  await vi.advanceTimersByTimeAsync(3000);
  await settle();
}

function remoteShiftCount(): number {
  return ((cloud.remote?.payload as AppData | undefined)?.shifts ?? []).length;
}

beforeEach(() => {
  cloud.remote = null;
  cloud.upsertError = null;
  cloud.dropNext = false;
  cloud.writeKinds = [];
  cloud.blindUpserts = 0;
  authCallback = null;
  changeHook = null;
  session = { user: { id: "user-1" } };
  local = makeData(1);
  Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
  window.localStorage.clear();
  vi.mocked(markBackup).mockClear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Ausgangslage: synchron mit Cloud (1 Schicht, Meta gesetzt). */
async function syncedStart() {
  const mod = await loadModule();
  mod.initCloudSync();
  await settle();
  expect(mod.getSyncState().status).toBe("synced");
  expect(cloud.writeKinds).toEqual(["insert"]);
  return mod;
}

describe("R6: ambiguous → kein Konflikt mit der eigenen Schreibung", () => {
  // (a) Schreibung angekommen, Antwort verloren, danach weitere lokale Änderung: früher „Konflikt", jetzt normal.
  it("(a) angekommen + weitere lokale Änderung: kein Konflikt, nächster Lauf schreibt per update (CAS)", async () => {
    const mod = await syncedStart();

    cloud.dropNext = true;
    await editLocally(2); // update landet (remote = 2 Schichten), Antwort geht verloren
    expect(remoteShiftCount()).toBe(2);
    expect(mod.getSyncState().status).toBe("error");

    await editLocally(3); // weitere Änderung vor dem nächsten Abgleich
    expect(mod.getSyncState().status).toBe("synced");
    expect(mod.getSyncState().status).not.toBe("conflict");
    expect(remoteShiftCount()).toBe(3);
    expect(cloud.writeKinds).toEqual(["insert", "update", "update"]);
    expect(cloud.blindUpserts).toBe(0);
  });

  it("(a2) angekommen, lokal unverändert: synchron ohne weitere Schreibung, Daten unverändert", async () => {
    const mod = await syncedStart();

    cloud.dropNext = true;
    await editLocally(2);
    expect(mod.getSyncState().status).toBe("error");
    const before = JSON.stringify(cloud.remote);

    vi.mocked(markBackup).mockClear();
    mod.retryPending();
    await settle();

    expect(mod.getSyncState()).toMatchObject({ status: "synced", pending: false });
    expect(cloud.writeKinds).toEqual(["insert", "update"]); // keine zweite Schreibung
    expect(JSON.stringify(cloud.remote)).toBe(before);
    expect(local.shifts).toHaveLength(2);
    expect(vi.mocked(markBackup)).toHaveBeenCalled();
  });

  // (b) Nicht angekommen: normaler Pfad, erneute bedingte Schreibung (kein blindes upsert).
  it("(b) nicht angekommen: nächster Lauf schreibt erneut per casWrite (update), nicht per upsert", async () => {
    const mod = await syncedStart();

    cloud.upsertError = { message: "network down" }; // ohne Datenbankcode → ambiguous, Server nicht erreicht
    await editLocally(2);
    expect(mod.getSyncState().status).toBe("error");
    expect(remoteShiftCount()).toBe(1);

    cloud.upsertError = null;
    mod.retryPending();
    await settle();

    expect(mod.getSyncState().status).toBe("synced");
    expect(remoteShiftCount()).toBe(2);
    expect(cloud.writeKinds).toEqual(["insert", "update", "update"]);
    expect(cloud.blindUpserts).toBe(0);
  });

  // (c) Zwischendurch hat ein anderes Gerät geschrieben: normaler Konflikt.
  it("(c) angekommen, dann fremde Schreibung (anderer Token, anderer Inhalt): normaler Konflikt, nichts überschrieben", async () => {
    const mod = await syncedStart();

    cloud.dropNext = true;
    await editLocally(2);
    expect(mod.getSyncState().status).toBe("error");

    cloud.remote = {
      payload: makeData(9),
      updated_at: new Date(Date.now() + 60_000).toISOString(),
    };
    local = makeData(3); // lokal weiter geändert
    changeHook?.(local);
    await vi.advanceTimersByTimeAsync(3000);
    await settle();

    expect(mod.getSyncState().status).toBe("conflict");
    expect(remoteShiftCount()).toBe(9);
    expect(cloud.writeKinds).toEqual(["insert", "update"]); // kein weiterer Schreibversuch
  });

  // (d) Scope-Wechsel verwirft den offenen Versuch.
  it("(d) Abmelden/Anmelden (Scope-Wechsel) verwirft den PendingWrite: kein Übernehmen der alten Schreibung", async () => {
    const mod = await syncedStart();

    cloud.dropNext = true;
    await editLocally(2);
    expect(mod.getSyncState().status).toBe("error");
    vi.mocked(markBackup).mockClear();

    authCallback?.("SIGNED_OUT", null);
    await settle();
    session = { user: { id: "user-1" } };
    authCallback?.("SIGNED_IN", session);
    await settle();

    // Ohne PendingWrite läuft der gewöhnliche Pfad (stilles Neu-Basieren); die „angekommen"-Übernahme mit markBackup fehlt.
    expect(vi.mocked(markBackup)).not.toHaveBeenCalled();
    expect(mod.getSyncState().status).not.toBe("error");
  });
});
