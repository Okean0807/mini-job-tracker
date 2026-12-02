/**
 * T-20 (BL-5): `account-gone` (FK 23503) bekommt eine eigene Fehlermeldung (AccountGoneError) und stoppt den
 * automatischen Abgleich bis zum Scope-Wechsel/Neuladen. forbidden/ambiguous bleiben `error.sync`.
 * Aufbau wie `cloud.sync.test.ts` (gemocktes Supabase-Double, Fake-Timer); echter Render der Einstellungs-Statuszeile.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppData } from "./types";
import { tl } from "@/lib/i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cloud = {
  remote: null as { payload: unknown; updated_at: string } | null,
  writeError: null as { code?: string; message: string } | null,
  writes: 0,
};

let authCallback: ((event: string, session: unknown) => void) | null = null;
let session: { user: { id: string } } | null = null;

vi.mock("@/integrations/supabase/client", async () => {
  const { makeBackupsTable } = await import("../../test-utils/backups-double");
  return {
    supabase: {
      from: () =>
        makeBackupsTable({
          read: () => cloud.remote,
          write: (_userId, row) => {
            cloud.remote = row;
          },
          onWrite: async () => {
            cloud.writes += 1;
            return cloud.writeError ? { error: cloud.writeError } : null;
          },
        }),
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

const DE_GONE =
  "Dieses Konto existiert in der Cloud nicht mehr. Die Cloud-Sicherung ist für dieses Konto nicht möglich. Deine Daten auf diesem Gerät bleiben erhalten.";

beforeEach(() => {
  cloud.remote = null;
  cloud.writeError = { code: "23503", message: "violates foreign key constraint" };
  cloud.writes = 0;
  authCallback = null;
  changeHook = null;
  session = { user: { id: "user-1" } };
  local = makeData(1);
  Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
  window.localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("T-20 account-gone", () => {
  it("(a) backupNow wirft AccountGoneError mit dem neuen Text; Status error trägt ihn", async () => {
    const mod = await loadModule();
    mod.initCloudSync();
    await settle();
    expect(mod.getSyncState()).toMatchObject({ status: "error", message: DE_GONE });

    const err = await mod.backupNow().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(mod.AccountGoneError);
    expect((err as Error).message).toBe(DE_GONE);
    expect(tl("de", "error.accountGone")).toBe(DE_GONE);
  });

  it("(a) UI: Einstellungs-Statuszeile zeigt den neuen Text", async () => {
    const mod = await loadModule();
    const { SyncStatusRow } = await import("../../routes/einstellungen");
    mod.initCloudSync();
    await settle();

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    act(() => {
      root.render(createElement(SyncStatusRow, { busy: false, setBusy: () => {} }));
    });
    expect(container.textContent).toContain(DE_GONE);
    act(() => root.unmount());
    container.remove();
  });

  it("(b) danach kein weiterer casWrite durch autoSync; nach Scope-Wechsel wieder", async () => {
    const mod = await loadModule();
    mod.initCloudSync();
    await settle();
    expect(cloud.writes).toBe(1);

    // Debounce, Online-Ereignis, retryPending, lokale Änderung: kein weiterer Schreibversuch.
    await vi.advanceTimersByTimeAsync(10_000);
    mod.retryPending();
    window.dispatchEvent(new Event("online"));
    changeHook?.({ ...local, shifts: [...local.shifts, { id: "neu" } as never] } as AppData);
    await vi.advanceTimersByTimeAsync(10_000);
    await settle();
    expect(cloud.writes).toBe(1);

    // Scope-Wechsel (Abmelden, anderes Konto): Cloud ist dort in Ordnung, autoSync schreibt wieder.
    cloud.writeError = null;
    authCallback?.("SIGNED_OUT", null);
    session = { user: { id: "user-2" } };
    authCallback?.("SIGNED_IN", session);
    await vi.advanceTimersByTimeAsync(10_000);
    await settle();
    expect(cloud.writes).toBeGreaterThan(1);
    expect(mod.getSyncState().status).toBe("synced");
  });

  it.each([
    ["forbidden", { code: "42501", message: "rls" }],
    ["ambiguous", { message: "network down" }],
  ])("(c) %s bleibt error.sync", async (_n, error) => {
    cloud.writeError = error;
    const mod = await loadModule();
    mod.initCloudSync();
    await settle();
    const err = await mod.backupNow().catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(mod.AccountGoneError);
    expect((err as Error).message).toBe(tl("de", "error.sync"));
    expect(mod.getSyncState().message).not.toBe(DE_GONE);
  });

  it("(d) lokale Daten bleiben unverändert, nichts wird gelöscht", async () => {
    const before = JSON.stringify(local);
    const mod = await loadModule();
    mod.initCloudSync();
    await settle();
    await mod.backupNow().catch(() => undefined);
    expect(JSON.stringify(local)).toBe(before);
    // Kein Latch-Eintrag im Speicher: keine Schlüssel mit „gone" o. ä.
    const keys = Array.from(
      { length: window.localStorage.length },
      (_, i) => window.localStorage.key(i) ?? "",
    );
    expect(keys.filter((k) => /gone/i.test(k))).toEqual([]);
  });
});
