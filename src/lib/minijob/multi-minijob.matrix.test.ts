/**
 * B3-1 / O4 – Verhaltensmatrix (T-12): welche Konfiguration schaltet die
 * "nicht belastbar"-Flags (Monat/Jahr/Prognose) und damit LimitCard,
 * LegalForecastCard, Jahresbericht, Statistik-Kachel und Limit-Benachrichtigung.
 * Die Karten lesen genau diese Flags (siehe routes/limit-o4-wiring.test.ts).
 * Mit R5 (T-14, Owner Variante B): Aktivität = Arbeit ODER bezahlte Abwesenheit (Urlaub, bezahlter
 * Krankheitstag, Feiertag an Plan-Arbeitstag); frei/sonstige und unbezahlte Tage zählen nicht;
 * ist die Bezahlung nicht sicher bestimmbar (Wartezeit nicht prüfbar, Krank >6 Wochen mit
 * offener O-2-Bestätigung, Feiertag ohne Plan), ist der Monat "unsicher": Status/Prozent
 * werden wie bei O4 unterdrückt, die Karten nennen "unbestimmt".
 * Ansicht je Zeile (LimitCard Monat): "multi" (O4) > "uncertain" (R5) > "normal".
 */
import { describe, expect, it } from "vitest";

import { effectiveLimitShares, limitAlertLevel } from "./limit-alert";
import {
  activityOptions,
  limitReliabilityFlags,
  multipleMinijobMonths,
  statusUnreliable,
  uncertainMinijobMonths,
  yearPeriod,
} from "./multi-minijob";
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
const MON_FRI = [true, true, true, true, true, false, false].map((active) => ({
  active,
  start: "08:00",
  end: "12:00",
  breakMinutes: 0,
}));
const planned = (id: string, extra: Partial<Job> = {}): Job => ({
  ...job(id, "minijob"),
  mode: "fest",
  week: MON_FRI,
  ...extra,
});
const FEB = "2026-02-10";

interface Row {
  name: string;
  jobs: Job[];
  shifts: Shift[];
  month: boolean;
  year: boolean;
  forecast: boolean;
  months: string[];
  /** R5: unsichere Monate (Jahr) und Flags je Bereich. */
  uncertainMonths?: string[];
  monthUncertain?: boolean;
  yearUncertain?: boolean;
  /** Bestätigte O-2-Monate (settings.sickContinuousConfirmations). */
  confirmed?: string[];
  /** Betrachteter Monat (0-basiert), Standard September. */
  viewMonth?: number;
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

/** 72 Krankheitstage am Stück (20.06.–30.08.): ab 01.08. (Tag 43) alles jenseits der 6-Wochen-Grenze. */
const longSick = (jobId: string): Shift[] => {
  const out: Shift[] = [];
  for (let i = 0; i < 72; i += 1) {
    const d = new Date(2026, 5, 20 + i);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    out.push(entry(`${jobId}-s${i}`, jobId, date, "krank"));
  }
  return out;
};
const ALL7 = Array.from({ length: 7 }, () => ({
  active: true,
  start: "08:00",
  end: "12:00",
  breakMinutes: 0,
}));
const B_ALL = planned("b", { week: ALL7 });

ROWS.push(
  {
    name: "R5: 2. Minijob nur 'frei' → keine Aktivität, nicht betroffen",
    jobs: [HB, A, B],
    shifts: [entry("1", "a", SEP), entry("2", "b", SEP, "frei")],
    month: false,
    year: false,
    forecast: false,
    months: [],
    uncertainMonths: [],
  },
  {
    name: "R5: 2. Minijob nur bezahlter Krankheitstag am Plan-Arbeitstag → aktiv, betroffen",
    jobs: [HB, planned("a"), planned("b")],
    shifts: [entry("1", "a", "2026-09-09"), entry("2", "b", "2026-09-09", "krank")],
    month: true,
    year: true,
    forecast: true,
    months: ["2026-09"],
    uncertainMonths: [],
  },
  {
    name: "R5: 2. Minijob nur Krankheitstag am planfreien Tag (unbezahlt) → nicht aktiv, nicht betroffen",
    jobs: [HB, planned("a"), planned("b")],
    shifts: [entry("1", "a", "2026-09-09"), entry("2", "b", "2026-09-12", "krank")], // Samstag
    month: false,
    year: false,
    forecast: false,
    months: [],
    uncertainMonths: [],
  },
  {
    name: "R5: 2. Minijob nur Krankheitstag, Beschäftigungsbeginn fehlt → UNBESTIMMT",
    jobs: [HB, planned("a"), { ...planned("b"), startDate: undefined as unknown as string }],
    shifts: [entry("1", "a", "2026-09-09"), entry("2", "b", "2026-09-09", "krank")],
    month: false,
    year: false,
    forecast: false,
    months: [],
    uncertainMonths: ["2026-09"],
    monthUncertain: true,
    yearUncertain: true,
  },
  {
    name: "R5: Krank >6 Wochen, O-2 noch offen → UNBESTIMMT (Beträge hängen an der Bestätigung)",
    jobs: [HB, planned("a"), B_ALL],
    shifts: [entry("1", "a", "2026-08-26"), ...longSick("b")],
    month: false,
    year: false,
    forecast: false,
    months: [],
    uncertainMonths: ["2026-08"],
    monthUncertain: true,
    yearUncertain: true,
    viewMonth: 7,
  },
  {
    name: "R5: dasselbe nach O-2-Bestätigung → unbezahlt, nicht aktiv, nicht betroffen",
    jobs: [HB, planned("a"), B_ALL],
    shifts: [entry("1", "a", "2026-08-26"), ...longSick("b")],
    month: false,
    year: false,
    forecast: false,
    months: [],
    uncertainMonths: [],
    confirmed: ["2026-08"],
    viewMonth: 7,
  },
);

describe("O4-Verhaltensmatrix (September 2026 betrachtet; R5-Zeilen siehe Namen)", () => {
  for (const r of ROWS) {
    it(r.name, () => {
      const options = activityOptions(
        r.confirmed
          ? { sickContinuousConfirmations: r.confirmed.map((month) => ({ month, signature: "x" })) }
          : undefined,
      );
      const f = limitReliabilityFlags(r.jobs, r.shifts, 2026, r.viewMonth ?? 8, options);
      expect({ month: f.month, year: f.year, forecast: f.forecast }).toEqual({
        month: r.month,
        year: r.year,
        forecast: r.forecast,
      });
      expect(multipleMinijobMonths(r.jobs, r.shifts, yearPeriod(2026), options)).toEqual(r.months);
      expect(uncertainMinijobMonths(r.jobs, r.shifts, yearPeriod(2026), options)).toEqual(
        r.uncertainMonths ?? [],
      );
      expect(!!f.monthUncertain).toBe(!!r.monthUncertain);
      expect(!!f.yearUncertain).toBe(!!r.yearUncertain);
      // Ansicht der Monatskarte (index.tsx: multipleMinijobs={month}, o4Uncertain={monthUncertain}).
      const view = f.month ? "multi" : f.monthUncertain ? "uncertain" : "normal";
      expect(view).toBe(r.month ? "multi" : r.monthUncertain ? "uncertain" : "normal");
      // Statistik-Jahreskachel/Jahresbericht/Prognose/Benachrichtigung: Status unterdrückt bei
      // Konstellation ODER Unbestimmtheit (statusUnreliable), sonst Prozent/Status wie gewohnt.
      const un = statusUnreliable(f);
      const level = limitAlertLevel(true, 120, 120, un);
      const shares = effectiveLimitShares(120, 120, un);
      expect(shares.month).toBe(un.month ? 0 : 120);
      expect(shares.year).toBe(un.year ? 0 : 120);
      expect(level).toBe(un.month && un.year ? null : "over");
    });
  }
});
