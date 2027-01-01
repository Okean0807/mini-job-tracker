import { describe, expect, it } from "vitest";

import { hasGeoConsent } from "./geo-consent";
import { isEligibleMinijobShift } from "./legal/employment";
import { isValidPayload } from "./payload";
import { getData, replaceAll } from "./store";

/** Import eines alten JSON-Backups (Krankheitstage, premium, ohne geoConsent) funktioniert unverändert. */
describe("Altes Backup ohne geoConsent", () => {
  const old = {
    shifts: [
      {
        id: "s1",
        jobId: "j1",
        date: "2026-11-09",
        start: "08:00",
        end: "12:00",
        breakMinutes: 0,
        kind: "krank",
      },
    ],
    jobs: [],
    settings: { defaultRate: 15, premium: true },
  };

  it("ist gültig, wird übernommen, Krankheitstag bleibt, keine Einwilligung", () => {
    expect(isValidPayload(old)).toBe(true);
    replaceAll(old as never);
    const data = getData();
    expect(data.shifts.filter((s) => s.kind === "krank")).toHaveLength(1);
    expect(data.settings.defaultRate).toBe(15);
    expect(data.settings.geoConsent).toBeUndefined();
    expect(hasGeoConsent()).toBe(false);
  });

  it("ungültiges geoConsent im Backup wird verworfen (= keine Einwilligung)", () => {
    replaceAll({ ...old, settings: { ...old.settings, geoConsent: { granted: "ja" } } } as never);
    expect(getData().settings.geoConsent).toBeUndefined();
    expect(hasGeoConsent()).toBe(false);
  });

  it("gültiges geoConsent bleibt erhalten", () => {
    const geoConsent = { granted: true, at: "2026-12-10T10:00:00.000Z" };
    replaceAll({ ...old, settings: { ...old.settings, geoConsent } } as never);
    expect(getData().settings.geoConsent).toEqual(geoConsent);
  });
});

describe("Altes Backup mit Arbeitsmodell „selbststaendig“ (bis v2.0.1)", () => {
  it("wird ohne Fehler importiert: flex, Aufträge bleiben, Einnahmen zählen nicht zur Minijob-Grenze", () => {
    const old = {
      shifts: [{ id: "s1", jobId: "j1", date: "2026-11-09", start: "08:00", end: "12:00" }],
      jobs: [
        { id: "j1", name: "Projekt", color: "#000", mode: "selbststaendig" },
        { id: "j2", name: "Café", color: "#111", mode: "fest", employmentType: "minijob" },
      ],
      orders: [{ id: "o1", title: "Auftrag", jobId: "j1" }],
      settings: { defaultRate: 15 },
    };
    expect(isValidPayload(old)).toBe(true);
    replaceAll(old as never);
    const data = getData();
    expect(data.jobs[0]).toMatchObject({ mode: "flex", employmentType: "selbststaendig" });
    expect(data.jobs[1]).toMatchObject({ mode: "fest", employmentType: "minijob" });
    expect(data.orders).toHaveLength(1);
    expect(isEligibleMinijobShift(data.shifts[0]!, data.jobs[0])).toBe(false);
  });
});
