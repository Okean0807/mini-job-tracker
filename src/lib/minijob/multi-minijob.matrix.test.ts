/**
 * B3-1 / O4 – Verhaltensmatrix (T-12): welche Konfiguration schaltet die
 * "nicht belastbar"-Flags (Monat/Jahr/Prognose) und damit LimitCard,
 * LegalForecastCard, Jahresbericht, Statistik-Kachel und Limit-Benachrichtigung.
 * Die Karten lesen genau diese Flags (siehe routes/limit-o4-wiring.test.ts).
 * Ohne R5 (4e4b64c): Aktivität = jeder Eintrag des Minijobs im Monat (Arbeit
 * oder bezahlte Abwesenheit); ein "unklar"-Zustand existiert nicht.
 */
import { describe, expect, it } from "vitest";

import { effectiveLimitShares, limitAlertLevel } from "./limit-alert";
import { limitReliabilityFlags, multipleMinijobMonths, yearPeriod } from "./multi-minijob";
import type { Job, Shift } from "./types";

const job = (id: string, type: NonNullable<Job["employmentType"]>): Job => ({
  id,
  name: id,
  color: "#000",
  mode: "flex",
  rate: 20,
  employmentType: type,
  startDate: "2026-01-01",
});
const entry = (id: string, jobId: string, date: string, kind: Shift["kind"] = "arbeit"): Shift => ({
  id,
  jobId,
  kind,
  date,
  start: "08:00",
  end: "12:00",
  breakMinutes: 0,
});

const HB = job("hb", "hauptbeschaeftigung");
const A = job("a", "minijob");
const B = job("b", "minijob");
const SEP = "2026-09-10";
const FEB = "2026-02-10";

interface Row {
  name: string;
  jobs: Job[];
  shifts: Shift[];
  month: boolean;
  year: boolean;
  forecast: boolean;
  months: string[];
}

const ROWS: Row[] = [
  {
    name: "1 Minijob allein",
    jobs: [A],
    shifts: [entry("1", "a", SEP)],
    month: false,
    year: false,
    forecast: false,
    months: [],
  },
  {
    name: "HB + 1 Minijob",
    jobs: [HB, A],
    shifts: [entry("1", "a", SEP)],
    month: false,
    year: false,
    forecast: false,
    months: [],
  },
  {
    name: "HB + 2 Minijobs, beide aktiv im Monat",
    jobs: [HB, A, B],
    shifts: [entry("1", "a", SEP), entry("2", "b", SEP)],
    month: true,
    year: true,
    forecast: true,
    months: ["2026-09"],
  },
  {
    name: "2 Minijobs ohne HB",
    jobs: [A, B],
    shifts: [entry("1", "a", SEP), entry("2", "b", SEP)],
    month: false,
    year: false,
    forecast: false,
    months: [],
  },
  {
    name: "HB + 2 Minijobs, einer im Monat untätig (aber im Februar aktiv)",
    jobs: [HB, A, B],
    shifts: [entry("1", "a", SEP), entry("2", "b", FEB), entry("3", "a", FEB)],
    month: false,
    year: true,
    forecast: true,
    months: ["2026-02"],
  },
  {
    name: "HB + 2 Minijobs, im 2. nur bezahlte Abwesenheit im Monat",
    jobs: [HB, A, B],
    shifts: [entry("1", "a", SEP), entry("2", "b", SEP, "urlaub")],
    month: true,
    year: true,
    forecast: true,
    months: ["2026-09"],
  },
];

describe("O4-Verhaltensmatrix (September 2026 betrachtet)", () => {
  for (const r of ROWS) {
    it(r.name, () => {
      const f = limitReliabilityFlags(r.jobs, r.shifts, 2026, 8);
      expect({ month: f.month, year: f.year, forecast: f.forecast }).toEqual({
        month: r.month,
        year: r.year,
        forecast: r.forecast,
      });
      expect(multipleMinijobMonths(r.jobs, r.shifts, yearPeriod(2026))).toEqual(r.months);
      // Benachrichtigung/Heute-Karte: bei Flag kein Status trotz 120 %-Anteilen.
      const level = limitAlertLevel(true, 120, 120, { month: f.month, year: f.year });
      const month = effectiveLimitShares(120, 120, { month: f.month, year: f.year });
      expect(month.month).toBe(f.month ? 0 : 120);
      expect(month.year).toBe(f.year ? 0 : 120);
      expect(level).toBe(f.month && f.year ? null : "over");
    });
  }
});
