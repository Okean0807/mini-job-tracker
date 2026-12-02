import { beforeEach, describe, expect, it, vi } from "vitest";

import { withSickConfirmations } from "./sick-confirmation";
import type { AppData, Customer, Job, Project, Shift } from "./types";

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

  /**
   * Führt `fn` aus und zählt dabei die setItem-Aufrufe auf window.localStorage. Ein Proxy über dem echten Storage ersetzt
   * `window.localStorage` nur für die Dauer von `fn` (Deskriptor wird danach wiederhergestellt; kein vi.spyOn, siehe oben).
   */
  function countSetItem(fn: () => void): number {
    const real = window.localStorage;
    const descriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
    let calls = 0;
    const counting = new Proxy(real, {
      get(target, prop) {
        if (prop === "setItem") {
          return (key: string, value: string) => {
            calls += 1;
            target.setItem(key, value);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === "function" ? (value as () => unknown).bind(target) : value;
      },
    });
    Object.defineProperty(window, "localStorage", { configurable: true, value: counting });
    try {
      fn();
    } finally {
      if (descriptor) Object.defineProperty(window, "localStorage", descriptor);
    }
    expect(window.localStorage).toBe(real);
    return calls;
  }

  it("schreibt und synchronisiert nicht, wenn das Event denselben Stand mit anderer Schlüsselreihenfolge liefert", () => {
    tabA.saveJob(JOB_A);
    sendStorageEvent(tabA, null); // Tab B übernimmt den Stand von Tab A
    expect(jobIds(tabB.getData())).toEqual(["jA"]);

    const key = tabA.dataStorageKey();
    const raw = window.localStorage.getItem(key) ?? "";
    const reverse = (value: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(value).reverse());
    const parsed = JSON.parse(raw) as AppData;
    const reordered = JSON.stringify({
      ...reverse(parsed as unknown as Record<string, unknown>),
      settings: reverse(parsed.settings as unknown as Record<string, unknown>),
      jobs: parsed.jobs.map((job) => reverse(job as unknown as Record<string, unknown>)),
    });
    expect(reordered).not.toBe(raw); // der Text ist wirklich ein anderer
    expect(JSON.stringify(JSON.parse(reordered).settings)).not.toBe(
      JSON.stringify(parsed.settings),
    );

    const hook = vi.fn();
    tabB.onDataChange(hook);
    const writes = countSetItem(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key,
          oldValue: raw,
          newValue: reordered,
          storageArea: window.localStorage,
        }),
      );
    });

    expect(writes).toBe(0);
    expect(hook).not.toHaveBeenCalled();
    expect(jobIds(tabB.getData())).toEqual(["jA"]);
    expect(window.localStorage.getItem(key)).toBe(raw);
  });

  it("schreibt nach dem Event an alle Tabs nicht im Kreis: setItem-Aufrufe wachsen nicht mehr", () => {
    let total = 0;
    const before = window.localStorage.getItem(tabA.dataStorageKey());
    total += countSetItem(() => tabA.saveJob(JOB_A));
    expect(total).toBe(1); // ein Schreibvorgang von Tab A

    const afterEvent = countSetItem(() => sendStorageEvent(tabA, before));
    expect(afterEvent).toBe(0); // Tab B (ohne eigene Änderungen) und Tab A (kennt den Text) schreiben nichts
    expect(jobIds(tabB.getData())).toEqual(["jA"]);

    // Beide Tabs mit eigenen Änderungen: Tab B schreibt einmal (Merge), danach bleibt es ruhig.
    const beforeB = window.localStorage.getItem(tabB.dataStorageKey());
    const writeB = countSetItem(() => tabB.saveJob(JOB_B));
    expect(writeB).toBe(1);
    const afterEventB = countSetItem(() => {
      sendStorageEvent(tabB, beforeB);
      sendStorageEvent(tabB, beforeB); // auch ein erneut zugestelltes Event löst nichts aus
    });
    expect(afterEventB).toBe(0);
    expect(jobIds(tabA.getData()).sort()).toEqual(["jA", "jB"]);
    expect(jobIds(tabB.getData()).sort()).toEqual(["jA", "jB"]);
    expect(jobIds(tabA.readScopeData(tabA.getActiveScope())).sort()).toEqual(["jA", "jB"]);
  });

  describe("Grabstein: Datenschlüssel eines Benutzer-Scopes von außen gelöscht (D-MT-2)", () => {
    const USER = { kind: "user", userId: "u-1" } as const;

    /** Beide Tabs im Benutzer-Scope, beide mit Daten (A schreibt, B lädt den Stand beim Wechsel). */
    function bothTabsWithUserData(): string {
      tabA.activateScope(USER);
      tabA.saveJob(JOB_A);
      tabB.activateScope(USER);
      expect(jobIds(tabB.getData())).toEqual(["jA"]);
      return tabA.dataStorageKey();
    }

    /** Wie `clearUserScopeLocalData`: Schlüssel entfernen. */
    function deleteKey(key: string, withEvent: boolean) {
      const oldValue = window.localStorage.getItem(key);
      window.localStorage.removeItem(key);
      if (withEvent) {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key,
            oldValue,
            newValue: null,
            storageArea: window.localStorage,
          }),
        );
      }
    }

    it("(h) leert nach dem Löschen-Event den Stand und lässt den Schlüssel gelöscht", () => {
      const key = bothTabsWithUserData();
      tabB.saveJob(JOB_B); // B hat jetzt eigene Daten (jA + jB)
      expect(jobIds(tabB.getData()).sort()).toEqual(["jA", "jB"]);
      deleteKey(key, true);

      expect(jobIds(tabB.getData())).toEqual([]);
      expect(tabB.getData().shifts).toEqual([]);
      expect(tabB.getData().settings.onboarded).not.toBe(true);
      expect(window.localStorage.getItem(key)).toBeNull();
      // Auch Tab A (kannte den Schlüssel) schreibt nichts zurück.
      expect(jobIds(tabA.getData())).toEqual([]);
      expect(window.localStorage.getItem(key)).toBeNull();

      // Der Grabstein bleibt bis zum Scope-Wechsel: ein später auftauchender Wert wird nicht übernommen.
      const late = JSON.stringify({ ...tabB.getData(), jobs: [JOB_A] });
      window.dispatchEvent(
        new StorageEvent("storage", {
          key,
          oldValue: null,
          newValue: late,
          storageArea: window.localStorage,
        }),
      );
      expect(jobIds(tabB.getData())).toEqual([]);
    });

    it("(i) schreibt danach nicht mehr, synchronisiert nicht und meldet keinen Speicherfehler", () => {
      const key = bothTabsWithUserData();
      deleteKey(key, true);
      const hook = vi.fn();
      tabB.onDataChange(hook);
      const failures = vi.fn();
      tabB.onPersistError(failures);
      const subscribers = vi.fn();
      const stop = tabB.onScopeChange(subscribers);

      tabB.saveJob(JOB_B);

      expect(window.localStorage.getItem(key)).toBeNull();
      expect(hook).not.toHaveBeenCalled();
      expect(tabB.isPersistFailed()).toBe(false);
      expect(failures).not.toHaveBeenCalled();
      expect(jobIds(tabB.getData())).toEqual(["jB"]); // nur im Arbeitsspeicher, UI bleibt bedienbar
      stop();
    });

    it("(j) ohne Event: Speichern nach dem Löschen legt den Schlüssel nicht neu an", () => {
      const key = bothTabsWithUserData();
      const hook = vi.fn();
      tabB.onDataChange(hook);
      deleteKey(key, false);

      tabB.saveJob(JOB_B);

      expect(window.localStorage.getItem(key)).toBeNull();
      expect(hook).not.toHaveBeenCalled();
      expect(tabB.isPersistFailed()).toBe(false);
      expect(jobIds(tabB.getData())).toEqual([]); // der Grabstein wird erst beim Speichern bemerkt: Stand wird geleert, auch die neue Eingabe
    });

    it("(k) nach dem Scope-Wechsel auf guest schreibt der Tab wieder normal", () => {
      const key = bothTabsWithUserData();
      deleteKey(key, true);
      tabB.activateScope({ kind: "guest" });
      const hook = vi.fn();
      tabB.onDataChange(hook);

      tabB.saveJob(JOB_B);

      const guestKey = tabB.dataStorageKey();
      expect(guestKey).not.toBe(key);
      expect(jobIds(tabB.readScopeData(tabB.getActiveScope()))).toEqual(["jB"]);
      expect(hook).toHaveBeenCalledTimes(1);
      expect(window.localStorage.getItem(key)).toBeNull();
    });

    it("(a) T-19: isScopeTombstoned() ist nach dem Löschen-Event wahr (in beiden Tabs) und nach dem Scope-Wechsel falsch", () => {
      const key = bothTabsWithUserData();
      expect(tabA.isScopeTombstoned()).toBe(false);
      expect(tabB.isScopeTombstoned()).toBe(false);
      deleteKey(key, true);
      expect(tabB.isScopeTombstoned()).toBe(true);
      expect(tabA.isScopeTombstoned()).toBe(true);
      tabB.activateScope({ kind: "guest" });
      expect(tabB.isScopeTombstoned()).toBe(false);
      expect(tabA.isScopeTombstoned()).toBe(true); // A bleibt unter dem Grabstein, bis A den Scope wechselt
    });

    it("(a2) T-19: ohne Event wird der Grabstein beim Speichern gesetzt, und das Setzen ändert nichts im Speicher", () => {
      const key = bothTabsWithUserData();
      deleteKey(key, false);
      expect(tabB.isScopeTombstoned()).toBe(false); // noch nicht bemerkt
      tabB.saveJob(JOB_B);
      expect(tabB.isScopeTombstoned()).toBe(true);
      expect(window.localStorage.getItem(key)).toBeNull();
    });

    it("(b) T-19: Gast-Scope: das Löschen des Schlüssels setzt keinen Grabstein (wie bisher)", () => {
      tabA.saveJob(JOB_A);
      const key = tabA.dataStorageKey();
      deleteKey(key, true);
      expect(tabA.isScopeTombstoned()).toBe(false);
      tabA.saveJob(JOB_B);
      expect(tabA.isScopeTombstoned()).toBe(false);
    });

    it("(l) guest-Scope: gelöschter Schlüssel wird beim nächsten Speichern wieder angelegt (wie bisher)", () => {
      tabA.saveJob(JOB_A);
      const key = tabA.dataStorageKey();
      expect(tabA.getActiveScope()).toEqual({ kind: "guest" });
      deleteKey(key, true);
      expect(jobIds(tabA.getData())).toEqual(["jA"]); // kein Grabstein im Gast-Scope

      const hook = vi.fn();
      tabA.onDataChange(hook);
      tabA.saveJob(JOB_B);

      expect(jobIds(tabA.readScopeData(tabA.getActiveScope())).sort()).toEqual(["jA", "jB"]);
      expect(hook).toHaveBeenCalledTimes(1);
    });

    it("(l2) Testmodus (demo): gelöschter Schlüssel wird ebenfalls wieder angelegt", () => {
      tabA.activateScope({ kind: "demo" });
      tabA.saveJob(JOB_A);
      const key = tabA.dataStorageKey();
      deleteKey(key, false);

      tabA.saveJob(JOB_B);

      expect(jobIds(tabA.readScopeData(tabA.getActiveScope())).sort()).toEqual(["jA", "jB"]);
    });
  });
});

/**
 * D-9: O-2-Bestätigungen und "aufgehoben"-Hinweise in zwei Tabs (Tests m–q).
 * Daten: ein fester Job (alle Tage) mit einer lückenlosen Krankheitskette ab 01.01.2026 (200 Tage);
 * ab dem 43. Tag weicht die Fortsetzungsregel vom Altverhalten ab → Monate März/Mai bestätigbar.
 */
describe("O-2-Bestätigungen in zwei Tabs (D-9)", () => {
  const day = { start: "09:00", end: "14:00", breakMinutes: 0 };
  const SICK_JOB: Job = {
    id: "jk",
    name: "Krank-Job",
    color: "#000",
    mode: "fest",
    rate: 15,
    startDate: "2025-01-01",
    week: Array.from({ length: 7 }, () => ({ active: true, ...day })),
  };
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const RUN: Shift[] = Array.from({ length: 200 }, (_, i) => {
    const date = iso(new Date(2026, 0, 1 + i));
    return { id: `k-${date}`, jobId: "jk", kind: "krank", date, ...day } as Shift;
  });
  const conf = (months: string[], existing?: unknown) =>
    withSickConfirmations(existing, months, RUN, [SICK_JOB]);

  let tabA: StoreTab;
  let tabB: StoreTab;

  const send = (tab: StoreTab, before: string | null) => {
    const key = tab.dataStorageKey();
    window.dispatchEvent(
      new StorageEvent("storage", {
        key,
        oldValue: before,
        newValue: window.localStorage.getItem(key),
        storageArea: window.localStorage,
      }),
    );
  };
  // Roher Speichertext (nicht `readScopeData`: dessen normalize würde ungültige Bestätigungen selbst verwerfen).
  const stored = (tab: StoreTab) =>
    JSON.parse(window.localStorage.getItem(tab.dataStorageKey()) ?? "{}") as AppData;
  const months = (tab: StoreTab) =>
    (stored(tab).settings.sickContinuousConfirmations ?? []).map((c) => c.month);

  beforeEach(async () => {
    vi.resetModules();
    window.localStorage.clear();
    tabA = await openTab();
    tabB = await openTab();
    // gemeinsamer Ausgangsstand: Tab A schreibt, Tab B übernimmt ihn (ohne eigene Änderungen)
    const before = window.localStorage.getItem(tabA.dataStorageKey());
    tabA.replaceAll({ jobs: [SICK_JOB], shifts: RUN });
    send(tabA, before);
    expect(tabB.getData().shifts).toHaveLength(RUN.length);
    expect(conf(["2026-03", "2026-05"])).toHaveLength(2);
  });

  it("(m) A bestätigt 2026-03, B bestätigt 2026-05 → im Speicher beide", () => {
    tabA.updateSettings({ sickContinuousConfirmations: conf(["2026-03"]) });
    tabB.updateSettings({ sickContinuousConfirmations: conf(["2026-05"]) });
    expect(months(tabB)).toEqual(["2026-03", "2026-05"]);
    expect(tabB.getData().settings.sickContinuousConfirmations?.map((c) => c.month)).toEqual([
      "2026-03",
      "2026-05",
    ]);
    expect(stored(tabB).settings.sickConfirmationsLapsed).toBeUndefined();
  });

  it("(n) A bestätigt 2026-03, B ändert eine Schicht im März → Bestätigung weg, März als aufgehoben", () => {
    tabA.updateSettings({ sickContinuousConfirmations: conf(["2026-03"]) });
    tabB.deleteShift("k-2026-03-10"); // verändert die Signatur des März
    expect(months(tabB)).toEqual([]);
    expect(stored(tabB).settings.sickConfirmationsLapsed).toEqual(["2026-03"]);
    // auch der Arbeitsspeicher von Tab B ist bereinigt (nicht erst beim nächsten Laden)
    expect(tabB.getData().settings.sickContinuousConfirmations).toBeUndefined();
    expect(tabB.getData().settings.sickConfirmationsLapsed).toEqual(["2026-03"]);
    expect(stored(tabB).shifts.some((s) => s.id === "k-2026-03-10")).toBe(false);
  });

  it("(o) A schließt den Hinweis zum aufgehobenen Monat, B tut nichts damit → Monat kehrt nicht zurück", () => {
    // Ausgangslage mit Hinweis in beiden Tabs
    const before = window.localStorage.getItem(tabA.dataStorageKey());
    tabA.updateSettings({ sickConfirmationsLapsed: ["2026-03"] });
    send(tabA, before);
    expect(tabB.getData().settings.sickConfirmationsLapsed).toEqual(["2026-03"]);

    tabA.updateSettings({ sickConfirmationsLapsed: [] }); // A schließt den Hinweis
    tabB.saveJob({ ...SICK_JOB, name: "Krank-Job (B)" }); // B ändert etwas anderes
    expect(stored(tabB).settings.sickConfirmationsLapsed ?? []).toEqual([]);
    expect(tabB.getData().settings.sickConfirmationsLapsed ?? []).toEqual([]);
    expect(stored(tabB).jobs[0]?.name).toBe("Krank-Job (B)");
  });

  it("(n2) Event mit ungeschriebenen lokalen Änderungen (Speicher voll): gemergte Bestätigung wird geprüft", () => {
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
      tabB.deleteShift("k-2026-03-10"); // ungeschrieben: B hält die Änderung nur im Speicher
    } finally {
      if (descriptor) Object.defineProperty(window, "localStorage", descriptor);
    }
    expect(tabB.isPersistFailed()).toBe(true);

    const before = window.localStorage.getItem(tabA.dataStorageKey());
    tabA.updateSettings({ sickContinuousConfirmations: conf(["2026-03"]) });
    send(tabA, before); // Event trifft B mit ungeschriebenen Änderungen → Merge-Zweig des Handlers

    expect(tabB.getData().settings.sickContinuousConfirmations).toBeUndefined();
    expect(tabB.getData().settings.sickConfirmationsLapsed).toEqual(["2026-03"]);
    expect(stored(tabB).settings.sickContinuousConfirmations).toBeUndefined();
    expect(stored(tabB).settings.sickConfirmationsLapsed).toEqual(["2026-03"]);
    expect(stored(tabB).shifts.some((s) => s.id === "k-2026-03-10")).toBe(false);
  });

  it("(q) storage-Event ohne lokale Änderungen schreibt nicht (kein Ping-Pong, auch mit Bestätigungen)", () => {
    const before = window.localStorage.getItem(tabA.dataStorageKey());
    tabA.updateSettings({ sickContinuousConfirmations: conf(["2026-03"]) });
    const writes = countSetItemOutside(() => send(tabA, before));
    expect(writes).toBe(0);
    expect(tabB.getData().settings.sickContinuousConfirmations?.map((c) => c.month)).toEqual([
      "2026-03",
    ]);
  });

  function countSetItemOutside(fn: () => void): number {
    const real = window.localStorage;
    const descriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
    let calls = 0;
    const counting = new Proxy(real, {
      get(target, prop) {
        if (prop === "setItem") {
          return (key: string, value: string) => {
            calls += 1;
            target.setItem(key, value);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === "function" ? (value as () => unknown).bind(target) : value;
      },
    });
    Object.defineProperty(window, "localStorage", { configurable: true, value: counting });
    try {
      fn();
    } finally {
      if (descriptor) Object.defineProperty(window, "localStorage", descriptor);
    }
    return calls;
  }
});

describe("Gelöschtes Job und parallele Schicht in zwei Tabs (D-15)", () => {
  const J: Job = { id: "jX", name: "Job X", color: "#222", mode: "flex" };
  const shiftFor = (id: string, jobId: string): Shift =>
    ({
      id,
      jobId,
      kind: "arbeit",
      date: "2026-03-02",
      start: "08:00",
      end: "12:00",
      breakMinutes: 0,
    }) as Shift;

  it("(f) A löscht J; B speichert vorher eine Schicht für J → im Speicher J und die Schicht", async () => {
    vi.resetModules();
    window.localStorage.clear();
    const tabA = await openTab();
    tabA.saveJob(J);
    const tabB = await openTab(); // beide kennen J
    tabA.deleteJob("jX"); // Speicher: ohne J
    tabB.saveShift(shiftFor("sB", "jX")); // B kennt die Löschung noch nicht

    const stored = tabB.readScopeData(tabB.getActiveScope());
    expect(jobIds(stored)).toContain("jX");
    expect((stored?.shifts ?? []).map((s) => s.id)).toContain("sB");
    expect(jobIds(tabB.getData())).toContain("jX");
  });
});

describe("Gelöschter Kunde und paralleles Projekt in zwei Tabs (D-15)", () => {
  const C = { id: "cX", name: "Kunde X" } as Customer;

  it("(f) A löscht C; B speichert vorher ein Projekt für C → im Speicher C und das Projekt", async () => {
    vi.resetModules();
    window.localStorage.clear();
    const tabA = await openTab();
    tabA.saveCustomer(C);
    const tabB = await openTab(); // beide kennen C
    tabA.deleteCustomer("cX"); // Speicher: ohne C
    tabB.saveProject({ id: "pB", customerId: "cX", name: "Projekt B" } as Project);

    const stored = tabB.readScopeData(tabB.getActiveScope());
    expect((stored?.customers ?? []).map((c) => c.id)).toContain("cX");
    expect((stored?.projects ?? []).map((p) => p.id)).toContain("pB");
    expect(tabB.getData().customers.map((c) => c.id)).toContain("cX");
  });
});
