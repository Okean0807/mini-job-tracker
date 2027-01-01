import { beforeEach, describe, expect, it, vi } from "vitest";

const { json_to_sheet, book_new, book_append_sheet, write, output, autoTableMock } = vi.hoisted(
  () => ({
    json_to_sheet: vi.fn(() => ({ "!cols": undefined as unknown })),
    book_new: vi.fn(() => ({})),
    book_append_sheet: vi.fn(),
    write: vi.fn(() => new Uint8Array([80, 75]).buffer),
    output: vi.fn(() => new Uint8Array([37, 80, 68, 70]).buffer),
    autoTableMock: vi.fn(),
  }),
);
vi.mock("xlsx", () => ({
  utils: { json_to_sheet, book_new, book_append_sheet },
  write,
  writeFile: vi.fn(),
}));
vi.mock("jspdf", () => ({
  jsPDF: vi.fn(function (this: unknown) {
    return { setProperties: vi.fn(), setFontSize: vi.fn(), text: vi.fn(), output };
  }),
}));
vi.mock("jspdf-autotable", () => ({ default: autoTableMock }));
vi.mock("./generated-docs", () => ({ saveAndRegisterBytes: vi.fn(() => ({ id: "g" })) }));

import { buildAnnualReport } from "./annual";
import { exportPdf, exportXlsx } from "./export";
import { setFeatureOverridesForTest } from "./feature-flags";
import { monthUsage } from "./limits";
import { payrollTotals, shiftPayroll, sickRecalcPreview } from "./payroll";
import { generateAbsence } from "./schedule";
import { DEFAULT_SETTINGS, type FixedDay, type Job, type Settings, type Shift } from "./types";

/**
 * D-30: SICK_PAY_ESTIMATE_ENABLED = false → Krankheitstage zählen als Tage, aber
 * die Entgeltfortzahlung wird nirgends in € berechnet. Dieselben Daten mit
 * eingeschaltetem Flag liefern die bisherigen Beträge (Vorher/Nachher).
 *
 * Datensatz: Fest-Job Mo–Fr 08–12 (4 h), 15 €/h, Beginn 01.09.2026.
 * Nov 2026: Arbeit 02.–06.11. (5 × 60 € = 300 €) + Krank 09.–13.11. (5 Tage, vorher 5 × 60 € = 300 €).
 */
const day = (active: boolean): FixedDay => ({
  active,
  start: "08:00",
  end: "12:00",
  breakMinutes: 0,
});
const JOB: Job = {
  id: "J",
  name: "Fest",
  color: "#123456",
  rate: 15,
  mode: "fest",
  employmentType: "minijob",
  startDate: "2026-09-01",
  week: [true, true, true, true, true, false, false].map(day),
} as Job;
const settings: Settings = { ...DEFAULT_SETTINGS, defaultRate: 15, bundesland: "BE" };
const work: Shift[] = ["02", "03", "04", "05", "06"].map(
  (d) =>
    ({
      id: `w${d}`,
      jobId: "J",
      date: `2026-11-${d}`,
      start: "08:00",
      end: "12:00",
      breakMinutes: 0,
      kind: "arbeit",
    }) as Shift,
);
const sick = generateAbsence(JOB, "krank", "2026-11-09", "2026-11-13", "BE");
const shifts: Shift[] = [...work, ...sick];
const resolve = (s: Shift) => ({
  job: JOB,
  defaultRate: 15,
  supplements: settings.supplements,
  history: shifts,
  ...(s ? {} : {}),
});
const ctxBase = { jobs: [JOB], bundesland: "BE", defaultRate: 15 };

const rowsOf = () => (json_to_sheet.mock.calls[0] as unknown as [Record<string, unknown>[]])[0];
const tableOf = () =>
  (autoTableMock.mock.calls[0] as unknown as [unknown, { body: string[][] }])[1].body;

function snapshot() {
  const totals = payrollTotals(shifts, resolve, shifts);
  const usage = monthUsage(shifts, resolve, settings, 2026, 10, "2026-11-30");
  const annual = buildAnnualReport(shifts, [JOB], settings, 2026, resolve);
  return {
    earnings: totals.earnings,
    absenceEarnings: totals.absenceEarnings,
    absenceHours: totals.paidAbsenceHours,
    limitUsed: usage.earnings,
    annualEarnings: annual.earnings,
    annualAbsence: annual.absenceEarnings,
    annualAbsenceHours: annual.absenceHours,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  json_to_sheet.mockReturnValue({ "!cols": undefined });
  book_new.mockReturnValue({});
  write.mockReturnValue(new Uint8Array([80, 75]).buffer);
  output.mockReturnValue(new Uint8Array([37, 80, 68, 70]).buffer);
});

describe("D-30 Entgeltfortzahlung in € aus (Flag false)", () => {
  it("Vorher (Flag true) / Nachher (Flag false) – Summen, Grenze, Jahresbericht", () => {
    setFeatureOverridesForTest({ sickPay: true });
    const before = snapshot();
    setFeatureOverridesForTest({});
    const after = snapshot();
    // Vorher: Arbeit 300 € + Krank 300 €
    expect(before).toMatchObject({
      earnings: 600,
      absenceEarnings: 300,
      absenceHours: 20,
      limitUsed: 600,
    });
    expect(before.annualEarnings).toBe(600);
    // Nachher: nur Arbeit, Krankheitsstunden (Tage) bleiben erfasst
    expect(after).toEqual({
      earnings: 300,
      absenceEarnings: 0,
      absenceHours: 20,
      limitUsed: 300,
      annualEarnings: 300,
      annualAbsence: 0,
      annualAbsenceHours: 20,
    });
    console.info("D-30 vorher/nachher", JSON.stringify({ before, after }));
  });

  it("jeder Krankheitstag: 0 €, bleibt Tag (paid, Stunden), Betrag unterdrückt", () => {
    setFeatureOverridesForTest({});
    for (const s of sick) {
      const p = shiftPayroll(s, { ...resolve(s) });
      expect(p.earnings).toBe(0);
      expect(p.base).toBe(0);
      expect(p.bonus).toBe(0);
      expect(p.paidAbsenceHours).toBe(4);
      expect(p.estimateSuppressed).toBe(true);
      expect(p.notice).toBeUndefined();
    }
    expect(sick).toHaveLength(5);
  });

  it("O-2-Neuberechnung: keine Vorschau", () => {
    setFeatureOverridesForTest({});
    expect(sickRecalcPreview(shifts, resolve)).toEqual([]);
  });

  it("XLSX: Krankheitszeilen 0 €, Summe = nur Arbeit, Hinweistext statt Grund", () => {
    setFeatureOverridesForTest({});
    exportXlsx(shifts, "t", { ...ctxBase, history: shifts });
    const rows = rowsOf();
    const sickRows = rows.filter(
      (r) => String(r["Art"] ?? "").length && /krank/i.test(String(r["Art"])),
    );
    expect(sickRows.length).toBe(5);
    for (const r of sickRows) {
      expect(r["Verdienst (€)"]).toBe(0);
      expect(String(r["Vergütung"])).toContain("nicht berechnet");
    }
    expect(rows[rows.length - 1]?.["Verdienst (€)"]).toBe(300);
  });

  it("PDF: keine Entgeltfortzahlung-Beträge in Krankheitszeilen", () => {
    setFeatureOverridesForTest({});
    exportPdf(shifts, "t", { ...ctxBase, history: shifts });
    const body = tableOf();
    const sickLines = body.filter((r) => /krank/i.test(r.join(" ")));
    expect(sickLines.length).toBe(5);
    for (const r of sickLines) {
      expect(r.join(" ").replace(/\u00a0/g, " ")).toContain("0,00 €");
      expect(r.join(" ")).not.toMatch(/60[,.]00/);
    }
  });
});
