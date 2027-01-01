import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SyncState } from "./cloud";
import { islandStatus } from "./island-status";
import {
  getData,
  pauseTimer,
  replaceAll,
  resumeTimer,
  startTimer,
  updateTimerBreak,
} from "./store";
import { finishTimer, timerBreakMinutes, timerEarnings, timerWorkedSeconds } from "./work-timer";
import { payrollOf } from "./service";

const at = (time: string) => new Date(`2026-12-02T${time}`);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at("08:00:00"));
  replaceAll({
    shifts: [],
    jobs: [{ id: "J", name: "Café", color: "#123456", rate: 15 }],
    settings: { language: "de", activeJobId: "J" },
  } as never);
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("Stempeluhr", () => {
  it("Pause hält Zeit und Verdienst an, Fortsetzen zählt weiter", () => {
    startTimer("J");
    vi.setSystemTime(at("10:00:00"));
    pauseTimer();
    vi.setSystemTime(at("10:30:00"));
    const paused = getData().timer!;
    expect(timerWorkedSeconds(paused, Date.now())).toBe(7200);
    expect(timerBreakMinutes(paused, Date.now())).toBe(30);
    expect(timerEarnings(paused, Date.now(), getData())).toBeCloseTo(30);
    resumeTimer();
    vi.setSystemTime(at("11:00:00"));
    const running = getData().timer!;
    expect(running.pausedAt).toBeUndefined();
    expect(timerWorkedSeconds(running, Date.now())).toBe(9000);
  });

  it("Stopp speichert genau den angezeigten Verdienst, auch aus der Pause heraus", () => {
    startTimer("J");
    vi.setSystemTime(at("10:00:00"));
    updateTimerBreak(getData().timer!.breakMinutes + 15);
    vi.setSystemTime(at("12:00:00"));
    pauseTimer();
    vi.setSystemTime(at("12:20:00"));
    const shown = timerEarnings(getData().timer!, Date.now(), getData());
    finishTimer();
    expect(getData().timer).toBeNull();
    expect(getData().shifts).toHaveLength(1);
    const saved = getData().shifts[0]!;
    expect(saved).toMatchObject({
      date: "2026-12-02",
      start: "08:00",
      end: "12:20",
      breakMinutes: 35,
      rate: 15,
      jobId: "J",
      kind: "arbeit",
    });
    expect(payrollOf(saved).earnings).toBeCloseTo(shown);
  });

  it("mehrere kurze Pausen werden erst beim Speichern gerundet", () => {
    startTimer("J");
    for (const [from, to] of [
      ["09:00:00", "09:00:20"],
      ["09:10:00", "09:10:20"],
      ["09:20:00", "09:20:20"],
    ] as const) {
      vi.setSystemTime(at(from));
      pauseTimer();
      vi.setSystemTime(at(to));
      resumeTimer();
    }
    vi.setSystemTime(at("10:00:00"));
    expect(timerWorkedSeconds(getData().timer!, Date.now())).toBe(7140);
    finishTimer();
    expect(getData().shifts[0]!.breakMinutes).toBe(1);
  });

  it("in der ersten Minute 0 €, auch mit Nachtzuschlag", () => {
    replaceAll({
      ...getData(),
      settings: {
        ...getData().settings,
        supplements: {
          ...getData().settings.supplements,
          night: { ...getData().settings.supplements.night, enabled: true },
        },
      },
    });
    startTimer("J");
    expect(timerEarnings(getData().timer!, Date.now() + 5000, getData())).toBe(0);
  });

  it("ohne laufende Uhr ändern Pause und Stopp nichts", () => {
    pauseTimer();
    resumeTimer();
    finishTimer();
    expect(getData().shifts).toEqual([]);
  });
});

describe("islandStatus", () => {
  const base = {
    status: "idle",
    signedIn: true,
    consentStatus: "granted",
    vaultUnlocked: false,
    vaultId: null,
    cloudVault: "unknown",
  } as Parameters<typeof islandStatus>[0];
  it.each([
    [{}, true, "local"],
    [{ signedIn: false, vaultUnlocked: true }, true, "local"],
    [{ consentStatus: "withdrawn", vaultUnlocked: true }, true, "local"],
    [{ vaultUnlocked: true }, false, "local"],
    [{ vaultUnlocked: true, status: "synced" }, true, "active"],
    [{ vaultUnlocked: true, status: "offline" }, true, "offline"],
    [{ vaultUnlocked: true, status: "error" }, true, "problem"],
    [{ vaultUnlocked: true, status: "conflict" }, true, "problem"],
    [{ status: "syncing" }, true, "syncing"],
    [{ status: "locked", vaultId: "v" }, true, "locked"],
    [{ vaultId: "v" }, true, "locked"],
    [{ status: "locked", cloudVault: "encrypted" }, true, "locked"],
    [{ status: "locked", cloudVault: "none" }, true, "setup"],
    [{ vaultId: "v", cloudVault: "none" }, true, "setup"],
  ] as const)("%j, Cloud=%s -> %s", (patch, cloud, expected) => {
    expect(islandStatus({ ...base, ...patch }, cloud)).toBe(expected);
  });
});
