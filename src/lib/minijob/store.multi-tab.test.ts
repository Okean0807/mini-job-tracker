import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppData, Job } from "./types";

type StoreTab = typeof import("./store");

/**
 * D-MT-1: Zwei Tabs teilen sich denselben localStorage, aber jeder Tab hält
 * seinen eigenen In-Memory-Stand. Speichern führt fremde Änderungen dreiseitig
 * (base / ours / theirs) zusammen, und ein storage-Event aktualisiert den Tab
 * ohne Neuladen. Diese Tests sichern beides ab.
 *
 * Zwei Tabs = zwei unabhängige Instanzen von `./store` über demselben
 * `window.localStorage` (zwei Importe, dazwischen `vi.resetModules()`).
 * Alles nach dem Öffnen läuft synchron und ohne Timer: der Ablauf ist
 * deterministisch.
 */

const JOB_A: Job = { id: "jA", name: "Tab A", color: "#000", mode: "flex" };
const JOB_B: Job = { id: "jB", name: "Tab B", color: "#111", mode: "flex" };

async function openTab(): Promise<StoreTab> {
  vi.resetModules();
  const tab = await import("./store");
  tab.loadFromStorage();
  return tab;
}

function jobIds(data: AppData | null | undefined): string[] {
  return (data?.jobs ?? []).map((job) => job.id);
}

describe("Store in zwei Tabs (D-MT-1)", () => {
  let tabA: StoreTab;
  let tabB: StoreTab;

  beforeEach(async () => {
    vi.resetModules();
    window.localStorage.clear();
    tabA = await openTab();
    tabB = await openTab();
  });

  // Ausgangslage: beide Tabs starten getrennt, im selben leeren Bestand.
  it("öffnet zwei getrennte Tabs im selben leeren Gast-Bestand", () => {
    expect(tabA).not.toBe(tabB);
    expect(tabA.getActiveScope()).toEqual({ kind: "guest" });
    expect(tabB.getActiveScope()).toEqual({ kind: "guest" });
    expect(tabA.dataStorageKey()).toBe(tabB.dataStorageKey());
    expect(jobIds(tabA.getData())).toEqual([]);
    expect(jobIds(tabB.getData())).toEqual([]);

    tabA.saveJob(JOB_A);
    expect(jobIds(tabA.readScopeData(tabA.getActiveScope()))).toEqual(["jA"]);
  });

  it("verliert keinen Job, wenn beide Tabs nacheinander speichern", () => {
    tabA.saveJob(JOB_A);
    tabB.saveJob(JOB_B);

    const stored = jobIds(tabA.readScopeData(tabA.getActiveScope()));
    expect(stored, "gespeicherter Stand nach Tab A und Tab B").toContain("jA");
    expect(stored, "gespeicherter Stand nach Tab A und Tab B").toContain("jB");
  });

  it("zeigt in Tab B den Job aus Tab A nach dem storage-Event ohne Neuladen", () => {
    const key = tabA.dataStorageKey();
    const oldValue = window.localStorage.getItem(key);
    tabA.saveJob(JOB_A);
    const newValue = window.localStorage.getItem(key);

    // Der Browser schickt das storage-Event nicht an den schreibenden Tab selbst – hier von Hand.
    window.dispatchEvent(
      new StorageEvent("storage", { key, oldValue, newValue, storageArea: window.localStorage }),
    );

    expect(jobIds(tabB.getData()), "Jobs im In-Memory-Stand von Tab B").toContain("jA");
  });

  it("gibt an den Sync keinen Stand ohne den Job aus Tab A weiter (oder meldet es)", () => {
    const payloads: AppData[] = [];
    tabB.onDataChange((data) => {
      payloads.push(data);
    });

    tabA.saveJob(JOB_A);
    tabB.saveJob(JOB_B);

    const lastIds = jobIds(payloads[payloads.length - 1]);
    const reported = tabB.isPersistFailed();
    expect(
      lastIds.includes("jA") || reported,
      `letzter Sync-Payload von Tab B: [${lastIds.join(", ")}] – jA fehlt; isPersistFailed() = ${reported}`,
    ).toBe(true);
  });

  function sendStorageEvent(tab: StoreTab, before: string | null) {
    const key = tab.dataStorageKey();
    window.dispatchEvent(
      new StorageEvent("storage", {
        key,
        oldValue: before,
        newValue: window.localStorage.getItem(key),
        storageArea: window.localStorage,
      }),
    );
  }

  it("behält in beiden Richtungen alle Jobs und lässt die Einstellungen beider Tabs unberührt", () => {
    tabA.updateSettings({ defaultRate: 17.5 });
    tabB.saveJob(JOB_B);
    const before = window.localStorage.getItem(tabA.dataStorageKey());
    tabA.saveJob(JOB_A);
    sendStorageEvent(tabA, before); // Tab B erfährt davon ohne Neuladen

    const stored = tabA.readScopeData(tabA.getActiveScope());
    expect(jobIds(stored).sort()).toEqual(["jA", "jB"]);
    expect(stored?.settings.defaultRate).toBe(17.5);
    expect(jobIds(tabA.getData()).sort()).toEqual(["jA", "jB"]);
    expect(jobIds(tabB.getData()).sort()).toEqual(["jA", "jB"]);
    expect(tabB.getData().settings.defaultRate).toBe(17.5);
  });

  it("gibt an den Sync den zusammengeführten Stand weiter (Tab B enthält jA und jB)", () => {
    const payloads: AppData[] = [];
    tabB.onDataChange((data) => {
      payloads.push(data);
    });
    tabA.saveJob(JOB_A);
    tabB.saveJob(JOB_B);

    expect(payloads).toHaveLength(1);
    expect(jobIds(payloads[0]).sort()).toEqual(["jA", "jB"]);
    expect(tabB.isPersistFailed()).toBe(false);
  });

  it("übernimmt eine Löschung aus Tab A in Tab B und stellt sie nicht wieder her", () => {
    tabA.saveJob(JOB_A);
    sendStorageEvent(tabA, null);
    expect(jobIds(tabB.getData())).toEqual(["jA"]);

    tabA.deleteJob("jA");
    tabB.saveJob(JOB_B);
    expect(jobIds(tabA.readScopeData(tabA.getActiveScope()))).toEqual(["jB"]);
  });

  it("nimmt bei gleichzeitiger Änderung desselben Jobs den Stand des speichernden Tabs", () => {
    tabA.saveJob(JOB_A);
    sendStorageEvent(tabA, null);
    tabA.saveJob({ ...JOB_A, name: "Name aus A" });
    tabB.saveJob({ ...JOB_A, name: "Name aus B" });

    const stored = tabA.readScopeData(tabA.getActiveScope());
    expect(stored?.jobs.map((j) => j.name)).toEqual(["Name aus B"]);
  });

  it("löst bei einem storage-Event ohne eigene Änderungen keinen Sync aus", () => {
    const hook = vi.fn();
    tabB.onDataChange(hook);
    const listener = vi.fn();
    const unsubscribe = tabB.onPersistError(listener);

    tabA.saveJob(JOB_A);
    sendStorageEvent(tabA, null);

    expect(jobIds(tabB.getData())).toEqual(["jA"]);
    expect(hook).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("ignoriert das eigene Event, fremde Schlüssel, gelöschte und unlesbare Werte", () => {
    tabA.saveJob(JOB_A);
    const key = tabA.dataStorageKey();
    const own = window.localStorage.getItem(key);
    const before = JSON.stringify(tabA.getData());
    const send = (init: StorageEventInit) =>
      window.dispatchEvent(
        new StorageEvent("storage", { storageArea: window.localStorage, ...init }),
      );

    send({ key, oldValue: null, newValue: own }); // Tab A kennt diesen Text bereits
    send({ key: "anderer-schluessel", oldValue: null, newValue: own });
    send({ key, oldValue: own, newValue: null }); // gelöscht
    send({ key, oldValue: own, newValue: "{kaputt" }); // unlesbar
    send({ key, oldValue: own, newValue: "[]" }); // kein Objekt

    expect(JSON.stringify(tabA.getData())).toBe(before);
    expect(window.localStorage.getItem(key)).toBe(own);
  });

  it("schreibt ungespeicherte Änderungen nach einem fremden Event zusammen mit dem fremden Stand", () => {
    const hook = vi.fn();
    tabB.onDataChange(hook);

    // Speicher voll: Lesen geht, Schreiben wirft (kein vi.spyOn: happy-dom fängt ein zweites Spy-Paar nicht ab).
    const real = window.localStorage;
    const descriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => real.getItem(key),
        setItem: () => {
          throw new Error("QuotaExceeded");
        },
        removeItem: (key: string) => real.removeItem(key),
      },
    });
    try {
      tabB.saveJob(JOB_B);
    } finally {
      if (descriptor) Object.defineProperty(window, "localStorage", descriptor);
    }
    expect(window.localStorage).toBe(real);
    expect(tabB.isPersistFailed()).toBe(true);
    expect(window.localStorage.getItem(tabB.dataStorageKey())).toBeNull();
    hook.mockClear();

    const before = window.localStorage.getItem(tabA.dataStorageKey());
    tabA.saveJob(JOB_A);
    sendStorageEvent(tabA, before);

    expect(jobIds(tabB.readScopeData(tabB.getActiveScope())).sort()).toEqual(["jA", "jB"]);
    expect(jobIds(tabB.getData()).sort()).toEqual(["jA", "jB"]);
    expect(tabB.isPersistFailed()).toBe(false);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(jobIds(hook.mock.calls[0]?.[0] as AppData).sort()).toEqual(["jA", "jB"]);
  });

  it("übernimmt bei geändertem Scope keine Änderungen eines fremden Scopes", () => {
    const guestKey = tabA.dataStorageKey();
    tabB.activateScope({ kind: "demo" });
    tabA.saveJob(JOB_A);
    sendStorageEvent(tabA, null);

    expect(window.localStorage.getItem(guestKey)).not.toBeNull();
    expect(jobIds(tabB.getData())).toEqual([]);
    expect(tabB.getActiveScope()).toEqual({ kind: "demo" });
  });
});
