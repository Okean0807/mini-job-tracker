import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OWN_WRITE_GUARD_MS } from "./store";
import type { AppData, Job } from "./types";

type StoreTab = typeof import("./store");

/**
 * D-17 / D-5: Reproduktion der Restrisiko-Race zweier Tabs (siehe `docs/design/WEB_LOCKS_D5.md`, Abschnitt 1.2).
 * T-27 reproduzierte die Verluste als `it.fails`; T-28 (D-17, Variante b, D-19) behebt sie mit dem „Wächter“ in `store.ts`
 * (`rescueOwnWrite`, `OWN_WRITE_GUARD_MS`); die Szenarien sind jetzt normale Tests. Der Restfall außerhalb des Fensters bleibt bewusst.
 *
 * Modell des veralteten Lesens: beide „Tabs" sind getrennte Instanzen von `./store` über demselben `window.localStorage`
 * (wie in `store.multi-tab.test.ts`). In einem echten Browser leben die Tabs in verschiedenen Prozessen; deren
 * `localStorage`-Cache sieht eine Schreibung des anderen Tabs erst nach 0,3–4 ms (gemessen in Chromium). Dazwischen
 * liefert `getItem` in Tab B noch den ALTEN Text, obwohl Tab A bereits geschrieben hat. Genau das bildet die Test-Hilfe
 * `armStaleRead` nach: sie ersetzt `window.localStorage` durch einen durchreichenden Proxy so, dass der NÄCHSTE Aufruf für den Daten-Schlüssel den
 * zuvor gelesenen (alten) Text liefert – genau einmal – und danach wieder durchreicht. Das ist deterministisch und
 * ändert nur die Antwort, nicht den Speicher: `setItem` von A bleibt wirksam, so wie die Schreibung von A im Browser
 * wirksam ist, auch wenn der Cache von B sie noch nicht sieht.
 */

const JOB_BASE: Job = { id: "jBase", name: "Basis", color: "#000", mode: "flex" };
const JOB_A: Job = { id: "jA", name: "Edit A", color: "#111", mode: "flex" };
const JOB_B: Job = { id: "jB", name: "Edit B", color: "#222", mode: "flex" };
const JOB_REMOTE: Job = { id: "jRemote", name: "Cloud", color: "#333", mode: "flex" };

async function openTab(): Promise<StoreTab> {
  vi.resetModules();
  const tab = await import("./store");
  tab.loadFromStorage();
  return tab;
}

function jobIds(data: AppData | null | undefined): string[] {
  return (data?.jobs ?? []).map((job) => job.id);
}

function storedJobIds(tab: StoreTab): string[] {
  return jobIds(tab.readScopeData(tab.getActiveScope()));
}

/**
 * Nach dem Aufruf liefert genau EIN `getItem(key)` `staleValue`; danach wird wieder durchgereicht.
 * happy-dom stellt `localStorage` als Proxy bereit (`Storage.prototype.getItem` wird nicht aufgerufen), daher wird der
 * Getter von `window.localStorage` durch einen durchreichenden Proxy ersetzt; `setItem` usw. bleiben unverändert wirksam.
 */
function armStaleRead(key: string, staleValue: string | null) {
  const descriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
  if (!descriptor) throw new Error("window.localStorage hat keinen Property-Descriptor");
  const real = window.localStorage;
  const probe = { armed: true, served: 0 };
  const wrapped = new Proxy(real, {
    get(target, prop) {
      if (prop === "getItem") {
        return (k: string) => {
          if (probe.armed && k === key) {
            probe.armed = false;
            probe.served += 1;
            return staleValue;
          }
          return target.getItem(k);
        };
      }
      const value = (target as unknown as Record<string | symbol, unknown>)[prop];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  Object.defineProperty(window, "localStorage", { configurable: true, get: () => wrapped });
  return { probe, restore: () => Object.defineProperty(window, "localStorage", descriptor) };
}

/** Zählt `setItem(key, …)`-Aufrufe (happy-dom: Proxy, siehe `armStaleRead`). */
function countSetItems(key: string) {
  const descriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
  if (!descriptor) throw new Error("window.localStorage hat keinen Property-Descriptor");
  const real = window.localStorage;
  const counter = { count: 0 };
  const wrapped = new Proxy(real, {
    get(target, prop) {
      if (prop === "setItem") {
        return (k: string, v: string) => {
          if (k === key) counter.count += 1;
          target.setItem(k, v);
        };
      }
      const value = (target as unknown as Record<string | symbol, unknown>)[prop];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  Object.defineProperty(window, "localStorage", { configurable: true, get: () => wrapped });
  return { counter, restore: () => Object.defineProperty(window, "localStorage", descriptor) };
}

function deliverStorageEvent(key: string, oldValue: string | null) {
  // Der Browser schickt das Event nur an andere Tabs; hier an A (die Instanz von B ist ein No-op: raw === knownRaw).
  window.dispatchEvent(
    new StorageEvent("storage", {
      key,
      oldValue,
      newValue: window.localStorage.getItem(key),
      storageArea: window.localStorage,
    }),
  );
}

describe("D-5: verlorene Schreibung bei veraltetem Lesen in Tab B", () => {
  let tabA: StoreTab;
  let tabB: StoreTab;
  let key: string;
  let rawBase: string | null;

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.resetModules();
    window.localStorage.clear();
    // Gemeinsamer Ausgangsstand R0 (nicht leer): beide Tabs kennen ihn (knownRaw = R0).
    const seed = await openTab();
    seed.saveJob(JOB_BASE);
    tabA = await openTab();
    tabB = await openTab();
    key = tabA.dataStorageKey();
    rawBase = window.localStorage.getItem(key);
  });

  it("Vorbereitung: A schreibt vor der Race wirklich, und die Überlagerung greift genau einmal", () => {
    expect(jobIds(tabA.getData())).toEqual(["jBase"]);
    expect(jobIds(tabB.getData())).toEqual(["jBase"]);

    tabA.saveJob(JOB_A);
    const rawAfterA = window.localStorage.getItem(key);
    expect(rawAfterA).not.toBe(rawBase);
    expect(storedJobIds(tabA)).toEqual(expect.arrayContaining(["jBase", "jA"]));

    const stale = armStaleRead(key, rawBase);
    try {
      // 1. Aufruf: veraltet (der Text von vor A). Danach wieder echt.
      expect(window.localStorage.getItem(key)).toBe(rawBase);
      expect(window.localStorage.getItem(key)).toBe(rawAfterA);
      expect(window.localStorage.getItem(key)).toBe(rawAfterA);
      expect(stale.probe.served).toBe(1);
    } finally {
      stale.restore();
    }
  });

  // D-5 Szenario 1: A speichert, B liest veraltet und speichert, A erhält das storage-Event von B.
  it("D-5 Szenario 1: Schreibung von A überlebt B (veraltetes Lesen) und das storage-Event", () => {
    tabA.saveJob(JOB_A);
    const rawAfterA = window.localStorage.getItem(key);

    const stale = armStaleRead(key, rawBase);
    try {
      tabB.saveJob(JOB_B); // persist() in B: getItem → veralteter Text R0 === knownRaw → kein Merge → setItem(R2 ohne jA)
      expect(stale.probe.served).toBe(1);
    } finally {
      stale.restore();
    }
    deliverStorageEvent(key, rawAfterA); // A: stableEqual(state, baseSnapshot) → übernimmt den Stand von B

    expect(storedJobIds(tabA), "Speicher nach der Race").toContain("jA");
    expect(jobIds(tabA.getData()), "In-Memory-Stand von A nach dem Event").toContain("jA");
    expect(storedJobIds(tabA), "die Schreibung von B bleibt erhalten").toContain("jB");
  });

  // D-5 Szenario 2: B wendet einen Cloud-Stand per replaceAll an (wie `applyRemote`, cloud.ts), während A gerade manuell speichert.
  it("D-5 Szenario 2: manuelle Änderung von A überlebt replaceAll in B (Autosync) bei veraltetem Lesen", () => {
    tabA.saveJob(JOB_A);
    const rawAfterA = window.localStorage.getItem(key);

    const remote: Partial<AppData> = { ...tabB.getData(), jobs: [JOB_BASE, JOB_REMOTE] };
    const stale = armStaleRead(key, rawBase);
    try {
      tabB.replaceAll(remote); // commit(next, false) → persist() mit veraltetem Lesen
      expect(stale.probe.served).toBe(1);
    } finally {
      stale.restore();
    }
    deliverStorageEvent(key, rawAfterA);

    expect(storedJobIds(tabA), "Speicher nach der Race").toContain("jA");
    expect(jobIds(tabA.getData()), "In-Memory-Stand von A nach dem Event").toContain("jA");
    expect(storedJobIds(tabA), "der Cloud-Stand aus B bleibt erhalten").toContain("jRemote");
  });

  /** Szenario 1 bis kurz vor dem Event: A schreibt jA, B schreibt jB mit veraltetem Lesen. Gibt den Rohtext von A zurück. */
  function raceUntilEvent(): string | null {
    tabA.saveJob(JOB_A);
    const rawAfterA = window.localStorage.getItem(key);
    const stale = armStaleRead(key, rawBase);
    try {
      tabB.saveJob(JOB_B);
    } finally {
      stale.restore();
    }
    return rawAfterA;
  }

  // (b) Außerhalb des Fensters: bisheriges Verhalten. Dokumentierter Restrisiko-Fall (WEB_LOCKS_D5.md, 6).
  it("außerhalb des Fensters (> OWN_WRITE_GUARD_MS) gilt das bisherige Verhalten: die Schreibung von A geht verloren (Restrisiko)", () => {
    vi.useFakeTimers({ toFake: ["performance", "Date"] });
    const rawAfterA = raceUntilEvent();
    vi.advanceTimersByTime(OWN_WRITE_GUARD_MS + 50);
    deliverStorageEvent(key, rawAfterA);

    expect(jobIds(tabA.getData())).not.toContain("jA"); // bewusst unverändert: so alt, dass es keine Race mehr sein kann
    expect(jobIds(tabA.getData())).toContain("jB");
  });

  it("im Fenster (knapp unter OWN_WRITE_GUARD_MS) wird gerettet", () => {
    vi.useFakeTimers({ toFake: ["performance", "Date"] });
    const rawAfterA = raceUntilEvent();
    vi.advanceTimersByTime(OWN_WRITE_GUARD_MS - 5);
    deliverStorageEvent(key, rawAfterA);

    expect(jobIds(tabA.getData())).toEqual(expect.arrayContaining(["jA", "jB"]));
  });

  // (c) Bewusstes Löschen durch den anderen Tab wird nicht wiederbelebt.
  it("löscht B später bewusst jA, bringt A es nicht zurück", () => {
    vi.useFakeTimers({ toFake: ["performance", "Date"] });
    tabA.saveJob(JOB_A);
    const rawAfterA = window.localStorage.getItem(key);
    deliverStorageEvent(key, rawBase); // B sieht jA ganz normal (A ignoriert: raw === knownRaw)
    expect(jobIds(tabB.getData())).toContain("jA");

    vi.advanceTimersByTime(OWN_WRITE_GUARD_MS + 50);
    tabB.deleteJob("jA");
    expect(storedJobIds(tabB)).not.toContain("jA");
    deliverStorageEvent(key, rawAfterA);

    expect(jobIds(tabA.getData())).not.toContain("jA");
    expect(storedJobIds(tabA)).not.toContain("jA");
  });

  // (d) Ein Event, das nicht unsere letzte Schreibung überschrieben hat, löst den Wächter nicht aus.
  it("oldValue ≠ letzte Schreibung von A: der Wächter greift nicht", () => {
    raceUntilEvent();
    deliverStorageEvent(key, '{"anderer":"stand"}');

    expect(jobIds(tabA.getData())).not.toContain("jA");
    expect(jobIds(tabA.getData())).toContain("jB");
  });

  // (e) Kein Ping-Pong: nach der Rettung schreibt A genau einmal; das Event dieser Schreibung löst in B keine neue Rettung aus.
  it("kein Ping-Pong: nach der Rettung bleibt die Zahl der Schreibungen begrenzt, beide Tabs konvergieren", () => {
    const rawAfterA = raceUntilEvent();
    const spy = countSetItems(key);
    try {
      const rawOfB = window.localStorage.getItem(key);
      deliverStorageEvent(key, rawAfterA); // A rettet und schreibt R4
      const rawAfterRescue = window.localStorage.getItem(key);
      expect(spy.counter.count).toBe(1);
      deliverStorageEvent(key, rawOfB); // Event der Rettung erreicht auch B
      deliverStorageEvent(key, rawAfterRescue); // und ein Doppel: ebenfalls ohne Wirkung
      expect(spy.counter.count).toBe(1);
    } finally {
      spy.restore();
    }
    expect(jobIds(tabA.getData()).sort()).toEqual(["jA", "jB", "jBase"]);
    expect(jobIds(tabB.getData()).sort()).toEqual(["jA", "jB", "jBase"]);
    expect(storedJobIds(tabA).sort()).toEqual(["jA", "jB", "jBase"]);
  });
});
