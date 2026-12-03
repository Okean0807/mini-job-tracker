/**
 * T-24 (BL-16): `settings.activeJobId` nach dem Zusammenführen zweier Tabs.
 * (d) B ohne eigene Änderungen: der Stand von A (deleteJob stellt activeJobId um) wird übernommen.
 * (e) B hat selbst activeJobId auf J gesetzt, A löscht J → activeJobId zeigt ins Leere; die Verbraucher fallen auf das
 *     erste Job zurück (kein Fehler, keine leere Auswahl).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { primaryWorkMode } from "./work-mode";
import { mergeAppData } from "./cross-tab-merge";
import { EMPTY_DATA } from "./store";
import type { AppData, Job, Shift } from "./types";

type StoreTab = typeof import("./store");

const J: Job = { id: "jJ", name: "J", color: "#000", mode: "flex" };
const K: Job = { id: "jK", name: "K", color: "#111", mode: "fest" };

async function openTab(): Promise<StoreTab> {
  vi.resetModules();
  const tab = await import("./store");
  tab.loadFromStorage();
  return tab;
}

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

describe("activeJobId nach dem Zusammenführen (BL-16)", () => {
  let tabA: StoreTab;
  let tabB: StoreTab;

  beforeEach(async () => {
    vi.resetModules();
    window.localStorage.clear();
    tabA = await openTab();
    tabA.saveJob(J); // erstes Job → activeJobId = J
    tabA.saveJob(K);
    tabB = await openTab(); // beide kennen J und K, activeJobId = J
    expect(tabB.getData().settings.activeJobId).toBe("jJ");
  });

  it("(d) B ohne eigene Änderungen: A löscht J → B übernimmt activeJobId = K (kein Verweis ins Leere)", () => {
    const before = window.localStorage.getItem(tabA.dataStorageKey());
    tabA.deleteJob("jJ");
    sendStorageEvent(tabB, before);
    const data = tabB.getData();
    expect(data.jobs.map((j) => j.id)).toEqual(["jK"]);
    expect(data.settings.activeJobId).toBe("jK");
  });

  it("(e) A löscht J, B (kennt es noch nicht) wählt J als aktiv → activeJobId wird bereinigt; Verbraucher fallen zurück", () => {
    tabB.updateSettings({ activeJobId: "jK" }); // Stand von B: K
    tabA.deleteJob("jJ"); // Speicher: ohne J; B kennt die Löschung noch nicht
    // B (zeigt J noch) wählt J als aktiv → dreiseitiges Zusammenführen: ours ändert activeJobId, theirs hat J gelöscht
    tabB.updateSettings({ activeJobId: "jJ" });
    const stored = tabB.readScopeData(tabB.getActiveScope());
    const ids = (stored?.jobs ?? []).map((j) => j.id);
    const active = stored?.settings.activeJobId;
    // Ergebnis festhalten (Befund): entweder bereinigt oder dangling – beides muss für die Verbraucher unschädlich sein.
    const dangling = active !== undefined && !ids.includes(active);
    // Verbraucher: primaryWorkMode fällt auf das erste aktive Job zurück.
    const jobs = stored?.jobs ?? [];
    expect(() => primaryWorkMode(jobs, active)).not.toThrow();
    expect(primaryWorkMode(jobs, active)).toBe(jobs[0]?.mode ?? "flex");
    expect(ids).toEqual(["jK"]);
    // Ohne die Bereinigung in mergeAppData bliebe activeJobId = J stehen (Befund BL-16).
    expect({ active, dangling }).toEqual({ active: undefined, dangling: false });
  });

  it("Verbraucher von activeJobId haben einen Fallback auf das erste Job (Quelltext)", () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
    const read = (p: string) => readFileSync(join(root, p), "utf8");
    expect(read("components/minijob/WorkTimer.tsx")).toMatch(
      /settings\.activeJobId\)\) \?\? jobs\[0\]/,
    );
    expect(read("components/minijob/ShiftDialog.tsx")).toMatch(
      /j\.id === settings\.activeJobId\) \?\? jobs\[0\]/,
    );
    expect(read("components/minijob/AbsenceDialog.tsx")).toMatch(/\?\? activeJobs\[0\]/);
    expect(read("lib/minijob/work-mode.ts")).toMatch(/preferred\?\.mode \?\? active\[0\]\?\.mode/);
    expect(read("routes/index.tsx")).toMatch(
      /jobs\.find\(\(j\) => j\.mode === "fest" && !j\.archived\)/,
    );
  });
});

describe("mergeAppData: activeJobId (BL-16)", () => {
  const withData = (patch: Partial<AppData>): AppData => ({ ...EMPTY_DATA, ...patch });
  const settingsWith = (activeJobId?: string) => {
    const next = { ...EMPTY_DATA.settings } as Record<string, unknown>;
    if (activeJobId) next["activeJobId"] = activeJobId;
    return next as unknown as AppData["settings"];
  };

  it("activeJobId auf ein gelöschtes Job → Schlüssel entfernt; gültiger bleibt", () => {
    const base = withData({ jobs: [J, K], settings: settingsWith("jK") });
    const ours = withData({ jobs: [J, K], settings: settingsWith("jJ") });
    const theirs = withData({ jobs: [K], settings: settingsWith("jK") });
    const merged = mergeAppData(base, ours, theirs);
    expect("activeJobId" in merged.settings).toBe(false);
    const ok = mergeAppData(base, withData({ jobs: [J, K], settings: settingsWith("jK") }), theirs);
    expect(ok.settings.activeJobId).toBe("jK");
  });

  it("wiederhergestelltes Job (Schicht verweist darauf) behält activeJobId", () => {
    const shift = { id: "s", jobId: "jJ", kind: "arbeit", date: "2026-03-02" } as unknown as Shift;
    const base = withData({ jobs: [J, K], settings: settingsWith("jK") });
    const ours = withData({ jobs: [J, K], shifts: [shift], settings: settingsWith("jJ") });
    const theirs = withData({ jobs: [K], settings: settingsWith("jK") });
    const merged = mergeAppData(base, ours, theirs);
    expect(merged.jobs.map((j) => j.id)).toContain("jJ");
    expect(merged.settings.activeJobId).toBe("jJ");
  });
});
