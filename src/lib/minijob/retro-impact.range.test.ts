/**
 * G5(1) (D-13): absenceRangeChange – Vorher/Nachher des eigenen Abwesenheitszeitraums auf Basis von
 * planAbsenceEdit (Basis main #158). Reine Berechnung, gleiche Bewertung wie retroImpact.
 */
import { describe, expect, it } from "vitest";

import { planAbsenceEdit } from "./absence-plan";
import { absenceRangeChange, needsRetroConfirmation, retroImpact } from "./retro-impact";
import { DEFAULT_SETTINGS, type FixedDay, type Job, type Shift } from "./types";

const d5 = { start: "09:00", end: "14:00", breakMinutes: 0 };
const days = (flags: boolean[]): FixedDay[] => flags.map((active) => ({ active, ...d5 }));
const MON_FRI = days([true, true, true, true, true, false, false]);
const JOB = {
  id: "j1",
  name: "Büro",
  color: "#000",
  mode: "fest",
  employmentType: "minijob",
  rate: 15,
  startDate: "2025-01-01",
  week: MON_FRI,
} as unknown as Job;
const settings = { ...DEFAULT_SETTINGS, bundesland: "BE" };
const urlaub = (date: string): Shift =>
  ({ id: `u-${date}`, jobId: "j1", kind: "urlaub", date, ...d5, rate: 15 }) as Shift;
const WEEK = ["2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10", "2026-09-11"];
const existing = WEEK.map(urlaub);
const previousIds = existing.map((s) => s.id);

function change(from: string, to: string, kind: Shift["kind"] = "urlaub", job: Job = JOB) {
  const plan = planAbsenceEdit({
    job,
    kind,
    from,
    to,
    bundesland: "BE",
    previousIds,
    existing,
  });
  const gone = new Set(plan.deleteIds);
  const replaced = new Set([...plan.updated, ...plan.created].map((s) => s.id));
  const after = [
    ...existing.filter((s) => !gone.has(s.id) && !replaced.has(s.id)),
    ...plan.updated,
    ...plan.created,
  ];
  return absenceRangeChange(
    existing,
    after,
    [job],
    settings,
    { previousIds, deleteIds: plan.deleteIds, created: plan.created },
    { from, to },
  );
}

describe("absenceRangeChange", () => {
  it("unverändert → null (keine Rückfrage)", () => {
    expect(change("2026-09-07", "2026-09-11")).toBeNull();
  });

  it("Anlegen (keine bisherigen Einträge) → immer null (Invariante T-13a)", () => {
    const plan = planAbsenceEdit({
      job: JOB,
      kind: "urlaub",
      from: "2026-09-14",
      to: "2026-09-18",
      bundesland: "BE",
      existing,
    });
    expect(
      absenceRangeChange(
        existing,
        [...existing, ...plan.created],
        [JOB],
        settings,
        { previousIds: [], deleteIds: [], created: plan.created },
        { from: "2026-09-14", to: "2026-09-18" },
      ),
    ).toBeNull();
  });

  it("Verkürzen 5 → 3 Tage: bisher 5 Tage / 375 €, neu 3 Tage / 225 €, nichts 'verloren' im neuen Zeitraum", () => {
    expect(change("2026-09-07", "2026-09-09")).toEqual({
      before: { days: 5, amount: 375 },
      after: { days: 3, amount: 225 },
      lost: 0,
      lostDays: [],
    });
  });

  it("Verlängern 5 → 10 Tage: 375 € → 750 €", () => {
    expect(change("2026-09-07", "2026-09-18")).toMatchObject({
      before: { days: 5, amount: 375 },
      after: { days: 10, amount: 750 },
      lost: 0,
    });
  });

  it("Verschieben bei gleicher Anzahl und gleichem Betrag → null", () => {
    expect(change("2026-09-14", "2026-09-18")).toBeNull();
  });

  it("Art-Wechsel Urlaub → Krank (in place): gleiche Tage, Entgelt ändert sich nur, wenn die Bewertung abweicht", () => {
    const r = change("2026-09-07", "2026-09-11", "krank");
    // Krank am Plan-Arbeitstag, Fall beginnt am Tag: bezahlt wie Urlaub → keine Änderung
    expect(r).toBeNull();
  });

  it("needsRetroConfirmation: nur mit range wahr; ohne Auswirkung auf andere Einträge sonst falsch", () => {
    const others = retroImpact(existing, existing, [JOB], settings, []);
    expect(needsRetroConfirmation(others)).toBe(false);
    const range = change("2026-09-07", "2026-09-09")!;
    expect(needsRetroConfirmation({ ...others, range })).toBe(true);
  });
});
