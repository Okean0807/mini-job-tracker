import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppData, Job } from "./types";

type StoreTab = typeof import("./store");

/**
 * D-MT-1: Zwei Tabs teilen sich denselben localStorage, aber jeder Tab hält
 * seinen eigenen In-Memory-Stand und schreibt bei jeder Änderung den ganzen
 * Stand zurück. Diese Tests halten den Datenverlust fest – der App-Code wird
 * hier nicht geändert.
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

  // Ausgangslage (muss grün sein): sonst würden die it.fails-Fälle aus dem falschen Grund scheitern.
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

  // D-MT-1: ожидаемо падает до T-02; после исправления заменить it.fails на it
  it.fails("verliert keinen Job, wenn beide Tabs nacheinander speichern", () => {
    tabA.saveJob(JOB_A);
    tabB.saveJob(JOB_B);

    const stored = jobIds(tabA.readScopeData(tabA.getActiveScope()));
    expect(stored, "gespeicherter Stand nach Tab A und Tab B").toContain("jA");
    expect(stored, "gespeicherter Stand nach Tab A und Tab B").toContain("jB");
  });

  // D-MT-1: ожидаемо падает до T-02; после исправления заменить it.fails на it
  it.fails("zeigt in Tab B den Job aus Tab A nach dem storage-Event ohne Neuladen", () => {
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

  // D-MT-1: ожидаемо падает до T-02; после исправления заменить it.fails на it
  it.fails("gibt an den Sync keinen Stand ohne den Job aus Tab A weiter (oder meldet es)", () => {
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
});
