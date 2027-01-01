import { describe, expect, it } from "vitest";

import { isEligibleMinijobShift } from "./legal/employment";
import { isValidPayload } from "./payload";
import { getData, loadFromStorage, replaceAll } from "./store";
import { applyAppearance } from "./theme";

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
    expect(getData().settings.geoConsent?.granted === true).toBe(false);
  });

  it("ungültiges geoConsent im Backup wird verworfen (= keine Einwilligung)", () => {
    replaceAll({ ...old, settings: { ...old.settings, geoConsent: { granted: "ja" } } } as never);
    expect(getData().settings.geoConsent).toBeUndefined();
    expect(getData().settings.geoConsent?.granted === true).toBe(false);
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

describe("Backup und Bestand aus v2.0.2 mit entfernten Funktionen", () => {
  const settings = {
    defaultRate: 15,
    onboarded: true,
    wizardCompletedAt: 5,
    language: "de",
    designStyle: "bento",
    uiMode: "simple",
    pinEnabled: true,
    pin: "4242",
    biometric: true,
    biometricCredentialId: "cred",
    geoConsent: { granted: true, at: "2026-12-10T10:00:00.000Z" },
    dashboard: {
      layout: "work",
      order: ["payday", "stats"],
      hidden: [],
      pinned: ["payday"],
      sizes: { payday: "large" },
    },
  };
  const old = {
    shifts: [
      {
        id: "s1",
        jobId: "j1",
        date: "2026-11-09",
        start: "08:00",
        end: "12:00",
        gps: { lat: 52.5, lng: 13.4 },
      },
    ],
    jobs: [{ id: "j1", name: "Café", color: "#000", mode: "flex", industrySectorId: "pflege" }],
    payments: [{ id: "p1", jobId: "j1", year: 2026, month: 10, amount: 400, date: "2026-11-15" }],
    orders: [{ id: "o1", title: "Auftrag", jobId: "j1", paymentId: "p1" }],
    documents: [{ id: "d1", name: "Vertrag.pdf" }],
    simpleMode: true,
    settings,
  };

  function check() {
    const data = getData();
    expect(data.shifts[0]).toMatchObject({ id: "s1", gps: { lat: 52.5, lng: 13.4 } });
    expect(data.jobs[0]).toMatchObject({ name: "Café", industrySectorId: "pflege" });
    expect(data.payments).toMatchObject([{ id: "p1", amount: 400 }]);
    expect(data.orders[0]).toMatchObject({ paymentId: "p1" });
    expect(data.settings).toMatchObject({
      onboarded: true,
      pinEnabled: false,
      biometric: false,
      designStyle: "fintech",
      uiMode: "standard",
      geoConsent: settings.geoConsent,
    });
    expect(data.settings.pin).toBeUndefined();
    expect(data.settings.biometricCredentialId).toBeUndefined();
    expect(data.settings.dashboard.order).not.toContain("payday");
    expect(() => applyAppearance(data.settings)).not.toThrow();
  }

  it("Import: gültig, Zahlungen und Koordinaten bleiben, keine Sperre, kein alter Stil", () => {
    expect(isValidPayload(old)).toBe(true);
    replaceAll(old as never);
    check();
  });

  it("Update auf dem Gerät: aktive PIN sperrt den Zugang nicht", () => {
    localStorage.setItem("minijob-active-scope-v1", "guest");
    localStorage.setItem("minijob-tracker-v1:guest", JSON.stringify(old));
    loadFromStorage();
    check();
  });
});
