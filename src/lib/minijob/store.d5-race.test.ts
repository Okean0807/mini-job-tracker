import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppData, Job } from "./types";

type StoreTab = typeof import("./store");

/**
 * D-17 / D-5: Reproduktion der Restrisiko-Race zweier Tabs (siehe `docs/design/WEB_LOCKS_D5.md`, Abschnitt 1.2).
 * Kein Fix: die beiden Szenarien sind `it.fails` und kippen erst, wenn D-5 (Variante b) umgesetzt ist.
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

  // D-5: ожидаемо падает до исправления (D-17, вариант b).
  // D-5 Szenario 1: A speichert, B liest veraltet und speichert, A erhält das storage-Event von B.
  it.fails(
    "D-5: erwartet fällt bis zur Behebung (D-17, Variante b): Schreibung von A überlebt B und das Event",
    () => {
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
    },
  );

  // D-5: ожидаемо падает до исправления (D-17, вариант b).
  // D-5 Szenario 2: B wendet einen Cloud-Stand per replaceAll an (wie `applyRemote`, cloud.ts), während A gerade manuell speichert.
  it.fails(
    "D-5: erwartet fällt bis zur Behebung (D-17, Variante b): manuelle Änderung von A überlebt replaceAll in B",
    () => {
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
    },
  );
});
