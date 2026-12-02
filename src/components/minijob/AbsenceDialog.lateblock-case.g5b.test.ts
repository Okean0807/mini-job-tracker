/**
 * G5b-Tests (T-15a) – Port von AbsenceDialog.lateblock-case.test.ts (variant-c, Stand 1441601) auf die
 * Basis (main #158). Nur Tests, kein Produktivcode. Ausgang je Fall: PASS (`it`), FAIL (`it.fails`,
 * Kommentar "G5b-FAIL: …"), N/A (kein Test; siehe docs/release/G5B_TEST_MATRIX.md). Erwartungen wie in
 * variant-c. Lib-Fälle (planAbsence/sickSplitImpact/shiftsAfterPlan) sind als Dialog-Szenarien im
 * Block "[data]" am Ende nachgebaut; reine API-Prüfungen sind N/A.
 *
 * Original: V10-LATEBLOCK-CASE (QA V10_LATEBLOCK_QA_R1, Orakel Abschnitt 7; Daten = fixture_A.json):
 * Krank 03.08.–02.10.2026 (Mo–Fr, Fall "old"); der Dialog bearbeitet nur den lückenlosen
 * Block 28.09.–02.10. Vorher (4db2a1c = 78ef353): neuer Fall → zweite 42-Tage-Frist.
 * Regeln (DECISIONS R3, Juri-Default; Juri 22.10.: neuer Zeitraum nie still zuordnen):
 *  (a) bearbeiteter Block des Falls, lückenlose Grenze (dazwischen nur laut gültigem Plan
 *      freie Tage) → bleibt derselbe Fall; ein NEUER Zeitraum neben einem Fall → Hinweis +
 *      Entscheidung (Haken) vor dem Speichern, ohne Haken Rückfrage „neuer Krankheitsfall“;
 *  (b) leerer Arbeitstag / unbekannter Plan an der Grenze → Warnung + Haken (Standard aus);
 *  (c) ≥ 6 leere Tage → nie; (d) gespeicherte Fälle/Einträge ohne sickCaseId unangetastet;
 *  (e) der Dialog zeigt, ob ein neuer Fall beginnt.
 * Echter Render, echter Store, echte Berechnung (kein Spy).
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AbsenceDialog } from "./AbsenceDialog";
import { isoDate } from "@/lib/minijob/calc";
import { payrollTotals, shiftPayroll } from "@/lib/minijob/payroll";
import { makeResolver } from "@/lib/minijob/resolve";
import { DEMO_SCOPE } from "@/lib/minijob/storage-scope";
import {
  activateScope,
  EMPTY_DATA,
  getData,
  loadFromStorage,
  replaceAll,
  useAppData,
} from "@/lib/minijob/store";
import {
  DEFAULT_SETTINGS,
  type AppData,
  type FixedDay,
  type Job,
  type Shift,
} from "@/lib/minijob/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const d5 = { start: "09:00", end: "14:00", breakMinutes: 0 };
const MON_FRI: FixedDay[] = [true, true, true, true, true, false, false].map((active) => ({
  active,
  ...d5,
}));
const JOB_PLAIN = {
  id: "j1",
  name: "Büro",
  color: "#0d9488",
  mode: "fest",
  employmentType: "minijob",
  rate: 15,
  startDate: "2025-01-01",
  week: MON_FRI,
} as unknown as Job;
/** History-Eintrag ohne Plan-Daten ab 17.08. → Plan davor unbekannt (P2-1b-Kontext). */
const JOB_HISTORY = {
  ...JOB_PLAIN,
  weekHistory: [{ effectiveFrom: "2026-08-17" }],
} as unknown as Job;

function eachDay(from: string, to: string, weekdaysOnly = false): string[] {
  const out: string[] = [];
  const d = new Date(from + "T12:00:00");
  const end = new Date(to + "T12:00:00");
  for (; d <= end; d.setDate(d.getDate() + 1)) {
    if (!weekdaysOnly || (d.getDay() >= 1 && d.getDay() <= 5)) out.push(isoDate(d));
  }
  return out;
}
const work = eachDay("2026-07-01", "2026-07-31", true).map(
  (date) => ({ id: `w-${date}`, jobId: "j1", kind: "arbeit", date, ...d5 }) as Shift,
);
const sickDay = (date: string, sickCaseId = "old") =>
  ({ id: `k-${date}`, jobId: "j1", kind: "krank", date, ...d5, rate: 15, sickCaseId }) as Shift;
const sick = eachDay("2026-08-03", "2026-10-02", true).map((d) => sickDay(d));
const SETTINGS = { ...DEFAULT_SETTINGS, bundesland: "BE" } as AppData["settings"];
/** Plan bis 28.09. unbekannt (QA-Variante F). */
const JOB_F = { ...JOB_PLAIN, weekHistory: [{ effectiveFrom: "2026-09-28" }] } as unknown as Job;
const LATE = { jobId: "j1", kind: "krank" as const, from: "2026-09-28", to: "2026-10-02" };

/** Erwartung nach Erweitern 28.09.–02.10. → 05.10. (ein Fall). */
const EXPECTED = {
  sickDays: 46,
  caseIds: ["old"],
  paidDays: 30,
  lastPaid: "2026-09-11",
  eur: 2250,
};

function summary(jobs: Job[], shifts: Shift[], settings: AppData["settings"]) {
  const res = makeResolver(jobs, settings);
  const k = shifts.filter((s) => s.kind === "krank").sort((a, b) => a.date.localeCompare(b.date));
  const paid = k.filter((s) => shiftPayroll(s, { ...res(s), history: shifts }).paid);
  return {
    cases: new Set(k.map((s) => s.sickCaseId ?? "-")).size,
    sickDays: k.length,
    paidDays: paid.length,
    lastPaid: paid.at(-1)?.date,
    eur: payrollTotals(k, res, shifts).earnings,
  };
}
/** Ergebnis-Tupel wie im QA-Bericht: Fälle / Krank-Tage / bezahlt / letzter bezahlt / €. */
const R = (cases: number, sickDays: number, paidDays: number, lastPaid: string, eur: number) => ({
  cases,
  sickDays,
  paidDays,
  lastPaid,
  eur,
});
const BEFORE = R(1, 45, 30, "2026-09-11", 2250);
const ONE_A = R(1, 46, 30, "2026-09-11", 2250);

let container: HTMLDivElement;
let root: Root;
let closed = 0;
const q = (sel: string) => document.querySelector<HTMLElement>(sel);
const tid = (id: string) => q(`[data-testid="${id}"]`);
function click(el: Element | null) {
  if (!el) throw new Error("element missing");
  act(() => (el as HTMLElement).click());
}
function setValue(el: HTMLElement | null, value: string) {
  if (!el) throw new Error("input missing");
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
function reload() {
  act(() => {
    loadFromStorage();
    activateScope(DEMO_SCOPE);
  });
}
function seed(jobs: Job[], shifts: Shift[]) {
  act(() =>
    replaceAll({
      ...EMPTY_DATA,
      jobs,
      shifts,
      settings: { ...SETTINGS, onboarded: true, localDemoMode: true },
    } as never),
  );
}
const snapshot = () => JSON.stringify(getData().shifts);
const savedSummary = () => {
  const d = getData();
  return summary(d.jobs, d.shifts, d.settings);
};
function Harness({ seedId, defaultFrom }: { seedId?: string; defaultFrom?: string }) {
  const data = useAppData();
  return createElement(AbsenceDialog, {
    open: true,
    onOpenChange: (open: boolean) => {
      if (!open) closed += 1;
    },
    jobs: data.jobs,
    shifts: data.shifts,
    seed: data.shifts.find((s) => s.id === seedId) ?? null,
    defaultKind: "krank",
    ...(defaultFrom ? { defaultFrom } : {}),
  });
}
function open(seedId?: string, defaultFrom?: string) {
  act(() => root.unmount());
  root = createRoot(container);
  act(() =>
    root.render(
      createElement(Harness, {
        ...(seedId ? { seedId } : {}),
        ...(defaultFrom ? { defaultFrom } : {}),
      }),
    ),
  );
}
const caseInfo = () => tid("absence-sick-case");
const linkBox = () => q('[data-testid="absence-sick-link"] input') as HTMLInputElement | null;
/** Speichern; erscheint die Vorher/Nachher-Rückfrage, wird bestätigt. */
function saveConfirm() {
  click(tid("absence-save"));
  if (tid("retro-impact-dialog")) click(tid("retro-impact-confirm"));
}
const rangeRow = () => tid("retro-impact-range-row");

beforeEach(() => {
  for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
    const key = window.localStorage.key(i);
    if (key?.startsWith("minijob-")) window.localStorage.removeItem(key);
  }
  loadFromStorage();
  act(() => activateScope(DEMO_SCOPE));
  closed = 0;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Dialog: Fallanzeige vor dem Speichern, Rückfrage, Haken (echter Store)", () => {
  for (const [name, job] of [
    ["A ohne Plan-Historie", JOB_PLAIN],
    ["B mit unvollständiger Plan-Historie", JOB_HISTORY],
  ] as const) {
    // deferred D-13: G2 — G5b-FAIL: Fallanzeige (absence-sick-case data-mode=continued) und Rückfrage mit eigenem Zeitraum (retro-impact-range-row) fehlen auf Basis; Speicherergebnis 1 Fall / 46 / 30 / 2250 € stimmt (siehe [data] A/B).
    it.fails(
      `${name}: zeigt „gehört zum Fall ab 03.08.“; Abbrechen ändert nichts; Bestätigen → 1 / 46 / 30 / 2250 €; erneut speichern verlustfrei`,
      () => {
        seed([job], [...work, ...sick]);
        const before = snapshot();
        open("k-2026-09-28");
        expect((q("#absence-from") as HTMLInputElement).value).toBe("2026-09-28");
        expect((q("#absence-to") as HTMLInputElement).value).toBe("2026-10-02");
        setValue(q("#absence-to"), "2026-10-05");
        expect(caseInfo()?.getAttribute("data-mode")).toBe("continued");
        expect(caseInfo()?.getAttribute("data-start")).toBe("2026-08-03");
        expect(caseInfo()?.textContent).toContain("03.08.2026");
        expect(tid("absence-sick-ambiguous")).toBeNull();
        click(tid("absence-save"));
        expect(tid("retro-impact-dialog")).not.toBeNull();
        expect(snapshot()).toBe(before);
        expect(rangeRow()?.getAttribute("data-days-before")).toBe("5");
        expect(rangeRow()?.getAttribute("data-before")).toBe("0.00");
        expect(rangeRow()?.getAttribute("data-days-after")).toBe("6");
        expect(rangeRow()?.getAttribute("data-after")).toBe("0.00");
        expect(tid("retro-impact-cases")).toBeNull(); // Zahl der Fälle bleibt 1
        click(tid("retro-impact-cancel"));
        expect(snapshot()).toBe(before);
        reload();
        expect(snapshot()).toBe(before);
        expect(savedSummary()).toEqual(BEFORE);

        click(tid("absence-save"));
        click(tid("retro-impact-confirm"));
        expect(savedSummary()).toEqual(ONE_A);
        reload();
        expect(savedSummary()).toEqual(ONE_A);
        expect(
          new Set(
            getData()
              .shifts.filter((s) => s.kind === "krank")
              .map((s) => s.sickCaseId),
          ),
        ).toEqual(new Set(["old"]));

        // erneut unverändert speichern (Block 28.09.–02.10. und Block 05.10.) → keine Änderung
        const afterSave = snapshot();
        open(getData().shifts.find((s) => s.date === "2026-09-28")!.id);
        expect((q("#absence-to") as HTMLInputElement).value).toBe("2026-10-02");
        click(tid("absence-save"));
        expect(tid("retro-impact-dialog")).toBeNull();
        const late = getData().shifts.find((s) => s.date === "2026-10-05")!;
        open(late.id);
        expect((q("#absence-from") as HTMLInputElement).value).toBe("2026-10-05");
        click(tid("absence-save"));
        expect(tid("retro-impact-dialog")).toBeNull();
        expect(snapshot()).toBe(afterSave);
        expect(savedSummary()).toEqual(ONE_A);
      },
    );
  }

  // deferred D-13: G2 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails(
    "H neuer Zeitraum 05.–09.10.: Hinweis + Haken (aus) vor dem Speichern; ohne Haken Rückfrage „1 → 2 Fälle, neuer Fall ab 05.10.“; Abbrechen ändert nichts",
    () => {
      seed([JOB_PLAIN], [...work, ...sick]);
      const before = snapshot();
      open(undefined, "2026-10-05");
      setValue(q("#absence-to"), "2026-10-09");
      expect(caseInfo()?.getAttribute("data-mode")).toBe("new");
      expect(caseInfo()?.getAttribute("data-start")).toBe("2026-10-05");
      expect(tid("absence-sick-ambiguous")?.getAttribute("data-boundary")).toBe("continuous");
      expect(tid("absence-sick-ambiguous")?.textContent).toContain("03.08.2026");
      expect(tid("absence-sick-ambiguous")?.textContent).toContain("Schließt direkt an");
      expect(tid("absence-sick-ambiguous")?.textContent).not.toContain("Unklare Grenze");
      expect(linkBox()?.checked).toBe(false);
      click(tid("absence-save"));
      expect(tid("retro-impact-dialog")).not.toBeNull();
      expect(snapshot()).toBe(before);
      expect(tid("retro-impact-cases-row")?.getAttribute("data-before")).toBe("1");
      expect(tid("retro-impact-cases-row")?.getAttribute("data-after")).toBe("2");
      expect(tid("retro-impact-new-case")?.getAttribute("data-start")).toBe("2026-10-05");
      click(tid("retro-impact-cancel"));
      expect(snapshot()).toBe(before);
      reload();
      expect(snapshot()).toBe(before);
      expect(savedSummary()).toEqual(BEFORE);
    },
  );

  // deferred D-13: G2 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("H ohne Haken bestätigt: getrennter Fall 2 / 50 / 35 / 09.10. / 2625 €", () => {
    seed([JOB_PLAIN], [...work, ...sick]);
    open(undefined, "2026-10-05");
    setValue(q("#absence-to"), "2026-10-09");
    click(tid("absence-save"));
    click(tid("retro-impact-confirm"));
    expect(savedSummary()).toEqual(R(2, 50, 35, "2026-10-09", 2625));
  });

  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails(
    "H mit Haken: Anzeige „zugeordnet ab 03.08.“, gespeichert 1 / 50 / 30 / 11.09. / 2250 €",
    () => {
      seed([JOB_PLAIN], [...work, ...sick]);
      open(undefined, "2026-10-05");
      setValue(q("#absence-to"), "2026-10-09");
      click(linkBox());
      expect(caseInfo()?.getAttribute("data-mode")).toBe("linked");
      expect(caseInfo()?.getAttribute("data-start")).toBe("2026-08-03");
      saveConfirm();
      expect(savedSummary()).toEqual(R(1, 50, 30, "2026-09-11", 2250));
    },
  );

  // deferred D-13: G2 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails(
    "A3 Verkürzen auf 01.10. im Dialog: Gesamt bleibt 2250 € (1 / 44 / 30 / 11.09.), Rückfrage zeigt 5 → 4 Tage",
    () => {
      seed([JOB_PLAIN], [...work, ...sick]);
      open("k-2026-09-28");
      setValue(q("#absence-to"), "2026-10-01");
      expect(caseInfo()?.getAttribute("data-mode")).toBe("continued");
      click(tid("absence-save"));
      expect(rangeRow()?.getAttribute("data-days-before")).toBe("5");
      expect(rangeRow()?.getAttribute("data-days-after")).toBe("4");
      expect(rangeRow()?.getAttribute("data-after")).toBe("0.00");
      expect(tid("retro-impact-cases")).toBeNull();
      click(tid("retro-impact-confirm"));
      expect(savedSummary()).toEqual(R(1, 44, 30, "2026-09-11", 2250));
    },
  );

  // deferred D-13: G1 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails(
    "A2 unklar: Warnung + Haken (aus) VOR dem Speichern; ohne Haken neuer Fall (2 / 46 / 36 / 2700 €), Abbrechen ändert nichts",
    () => {
      seed([JOB_PLAIN], [...work, ...sick]);
      const before = snapshot();
      open("k-2026-09-28");
      setValue(q("#absence-from"), "2026-09-29");
      setValue(q("#absence-to"), "2026-10-06");
      expect(tid("absence-sick-ambiguous")).not.toBeNull();
      expect(tid("absence-sick-link")?.getAttribute("data-case-start")).toBe("2026-08-03");
      expect(tid("absence-sick-ambiguous")?.getAttribute("data-boundary")).toBe("ambiguous");
      expect(tid("absence-sick-ambiguous")?.textContent).toContain("Unklare Grenze");
      expect(linkBox()?.checked).toBe(false);
      expect(caseInfo()?.getAttribute("data-mode")).toBe("new");
      expect(caseInfo()?.getAttribute("data-start")).toBe("2026-09-29");
      click(tid("absence-save"));
      expect(tid("retro-impact-dialog")).not.toBeNull();
      expect(tid("retro-impact-cases-row")?.getAttribute("data-after")).toBe("2");
      expect(tid("retro-impact-new-case")?.getAttribute("data-start")).toBe("2026-09-29");
      click(tid("retro-impact-cancel"));
      expect(snapshot()).toBe(before);
      saveConfirm();
      expect(savedSummary()).toEqual(R(2, 46, 36, "2026-10-06", 2700));
    },
  );

  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("A2 mit Haken: Anzeige „zugeordnet“, gespeichert 1 / 46 / 30 / 11.09. / 2250 €", () => {
    seed([JOB_PLAIN], [...work, ...sick]);
    open("k-2026-09-28");
    setValue(q("#absence-from"), "2026-09-29");
    setValue(q("#absence-to"), "2026-10-06");
    click(linkBox());
    expect(linkBox()?.checked).toBe(true);
    expect(caseInfo()?.getAttribute("data-mode")).toBe("linked");
    expect(caseInfo()?.getAttribute("data-start")).toBe("2026-08-03");
    saveConfirm();
    expect(savedSummary()).toEqual(R(1, 46, 30, "2026-09-11", 2250));
  });

  // deferred D-13: G1 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails("F (Plan an der Grenze unbekannt) mit Haken: 1 / 46 / 15 / 21.08. / 1125 €", () => {
    seed([JOB_F], [...work, ...sick]);
    open("k-2026-09-28");
    setValue(q("#absence-to"), "2026-10-05");
    expect(tid("absence-sick-ambiguous")).not.toBeNull();
    click(linkBox());
    saveConfirm();
    expect(savedSummary()).toEqual(R(1, 46, 15, "2026-08-21", 1125));
  });

  // deferred D-13: G2 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails("G (Arbeit 25.09.): kein Haken, Anzeige „neuer Fall ab 28.09.“", () => {
    const g = [
      ...work,
      ...eachDay("2026-08-03", "2026-09-24", true).map((d) => sickDay(d)),
      { id: "w-2026-09-25", jobId: "j1", kind: "arbeit", date: "2026-09-25", ...d5 } as Shift,
      ...eachDay("2026-09-28", "2026-10-02", true).map((d) => sickDay(d, "c2")),
    ];
    seed([JOB_PLAIN], g);
    open("k-2026-09-28");
    setValue(q("#absence-to"), "2026-10-05");
    expect(tid("absence-sick-link")).toBeNull();
    expect(caseInfo()?.getAttribute("data-mode")).toBe("new");
    expect(caseInfo()?.getAttribute("data-start")).toBe("2026-09-28");
    saveConfirm();
    expect(savedSummary()).toEqual(R(2, 45, 36, "2026-10-05", 2700));
  });
});

/**
 * QA-Delta P2-1 (V10_LATEBLOCK_DELTA_QA_R1, Regel W-1/K-05): Eine Änderung, die IM Fall eine
 * Lücke von ≥ 6 leeren Kalendertagen erzeugt, wird nie still gespeichert und bleibt nie ein
 * Fall (auch nicht per Haken). Die späteren Blöcke bekommen erst im bestätigten Speichern eine
 * neue sickCaseId; Abbrechen ändert nichts.
 */
describe("Lücke ≥ 6 Tage im Fall durch Verkürzen (QA-Delta P2-1)", () => {
  const before = [...work, ...sick];
  const MID = { jobId: "j1", kind: "krank" as const, from: "2026-09-14", to: "2026-09-18" };
  const casesOf = (shifts: Shift[]) => {
    const by = new Map<string, string[]>();
    for (const s of shifts
      .filter((x) => x.kind === "krank")
      .sort((a, b) => a.date.localeCompare(b.date))) {
      by.set(s.sickCaseId ?? "-", [...(by.get(s.sickCaseId ?? "-") ?? []), s.date]);
    }
    return [...by.entries()].map(([id, d]) => ({
      old: id === "old",
      days: d.length,
      from: d[0],
      to: d.at(-1),
    }));
  };
  const M5_CASES = [
    { old: true, days: 31, from: "2026-08-03", to: "2026-09-14" },
    { old: false, days: 10, from: "2026-09-21", to: "2026-10-02" },
  ];

  // deferred D-13: G4 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails(
    "Dialog M5: Hinweis vor dem Speichern, Rückfrage „1 → 2 Fälle, neuer Fall ab 21.09.“ mit Tagen/€; Abbrechen + Neuladen ändern nichts; Bestätigen → 2 / 41 / 40 / 3000 €",
    () => {
      seed([JOB_PLAIN], before);
      const snap = snapshot();
      open("k-2026-09-14");
      expect((q("#absence-to") as HTMLInputElement).value).toBe("2026-09-18");
      setValue(q("#absence-to"), "2026-09-14");
      expect(tid("absence-sick-split")?.getAttribute("data-start")).toBe("2026-09-21");
      expect(tid("absence-sick-split")?.textContent).toContain("21.09.2026");
      click(tid("absence-save"));
      expect(tid("retro-impact-dialog")).not.toBeNull();
      expect(snapshot()).toBe(snap);
      expect(tid("retro-impact-cases-row")?.getAttribute("data-before")).toBe("1");
      expect(tid("retro-impact-cases-row")?.getAttribute("data-after")).toBe("2");
      expect(tid("retro-impact-new-case")?.getAttribute("data-start")).toBe("2026-09-21");
      // betroffen: Block 14.–18.09. (5) + umgeschriebene 21.09.–02.10. (10); vorher alle jenseits 42 Tage
      expect(rangeRow()?.getAttribute("data-days-before")).toBe("15");
      expect(rangeRow()?.getAttribute("data-before")).toBe("0.00");
      expect(rangeRow()?.getAttribute("data-days-after")).toBe("11");
      expect(rangeRow()?.getAttribute("data-after")).toBe("750.00");
      click(tid("retro-impact-cancel"));
      expect(snapshot()).toBe(snap);
      reload();
      expect(snapshot()).toBe(snap);
      expect(savedSummary()).toEqual(BEFORE);
      click(tid("absence-save"));
      click(tid("retro-impact-confirm"));
      expect(savedSummary()).toEqual(R(2, 41, 40, "2026-10-02", 3000));
      expect(casesOf(getData().shifts)).toEqual(M5_CASES);
      reload();
      expect(savedSummary()).toEqual(R(2, 41, 40, "2026-10-02", 3000));
    },
  );

  // deferred D-13: G4 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails(
    "Dialog: auch MIT Haken bleibt es bei 6-Tage-Lücke kein Fall (11.09. leer, 14.–18.09. → 14.09.): Rückfrage 1 → 2, 2 / 40 / 39 / 2925 €",
    () => {
      seed(
        [JOB_PLAIN],
        before.filter((s) => s.date !== "2026-09-11"),
      );
      open("k-2026-09-14");
      setValue(q("#absence-to"), "2026-09-14");
      expect(tid("absence-sick-ambiguous")?.getAttribute("data-boundary")).toBe("ambiguous");
      click(linkBox());
      expect(caseInfo()?.getAttribute("data-mode")).toBe("linked");
      expect(tid("absence-sick-split")?.getAttribute("data-start")).toBe("2026-09-21");
      click(tid("absence-save"));
      expect(tid("retro-impact-cases-row")?.getAttribute("data-after")).toBe("2");
      click(tid("retro-impact-confirm"));
      expect(savedSummary()).toEqual(R(2, 40, 39, "2026-10-02", 2925));
    },
  );
});

/**
 * t653u (QA R2b P2-R2b-1, Regel W-1/K-05): unklare linke Grenze (11.09. leer) + neue Lücke
 * 15.–20.09. (6 leere Kalendertage) rechts vom bearbeiteten Block. Die späteren Blöcke ab 21.09.
 * bleiben weder ohne noch mit Haken still im alten Fall: Sie werden – wie bei jeder neuen
 * 6-Tage-Lücke (4c76a20) – ein eigener Fall. Ohne Haken ist 14.09. ein neuer Fall (Regel (b)),
 * mit Haken gehört 14.09. zum Fall ab 03.08. (Regel H bleibt: Zuordnung nur per Haken).
 * Echte Berechnung, echter Store, keine Spies.
 */
describe("t653u: unklare Grenze + neue Lücke ≥ 6 Tage → spätere Blöcke nie still im alten Fall", () => {
  const before = [...work, ...sick].filter((s) => s.date !== "2026-09-11");
  const MID = { jobId: "j1", kind: "krank" as const, from: "2026-09-14", to: "2026-09-18" };
  /** Fälle nach Datum: id "old" bleibt "old", jede andere id als "neu ab <Beginn>". */
  const casesOf = (shifts: Shift[]) => {
    const by = new Map<string, string[]>();
    for (const s of shifts
      .filter((x) => x.kind === "krank")
      .sort((a, b) => a.date.localeCompare(b.date))) {
      by.set(s.sickCaseId ?? "-", [...(by.get(s.sickCaseId ?? "-") ?? []), s.date]);
    }
    return [...by.entries()].map(([id, d]) => ({
      case: id === "old" ? "old" : id === "-" ? "-" : `neu ab ${d[0]}`,
      days: d.length,
      from: d[0],
      to: d.at(-1),
    }));
  };
  const BEFORE_P2 = R(1, 44, 29, "2026-09-10", 2175);
  const OFF_CASES = [
    { case: "old", days: 29, from: "2026-08-03", to: "2026-09-10" },
    { case: "neu ab 2026-09-14", days: 1, from: "2026-09-14", to: "2026-09-14" },
    { case: "neu ab 2026-09-21", days: 10, from: "2026-09-21", to: "2026-10-02" },
  ];
  const ON_CASES = [
    { case: "old", days: 30, from: "2026-08-03", to: "2026-09-14" },
    { case: "neu ab 2026-09-21", days: 10, from: "2026-09-21", to: "2026-10-02" },
  ];

  const L = before;
  const entry = (date: string, kind: string) =>
    ({ id: `x-${date}`, jobId: "j1", kind, date, ...d5 }) as Shift;

  it("Ausgangslage: 1 Fall / 44 / 29 / 10.09. / 2175 €", () => {
    expect(summary([JOB_PLAIN], before, SETTINGS)).toEqual(BEFORE_P2);
  });

  // deferred D-13: G4 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case data-mode, absence-sick-split, retro-impact-cases-row/-split-totals); Datenergebnis: Basis behält EINEN Fall (1 / 40 / 29 / 10.09. / 2175 €), variant-c trennt (2 / 40 / 40 / 3000 €).
  it.fails(
    "N12 Dialog: kein „lückenlos“-Text bei 6-Tage-Lücke; Anzeige „neuer Fall ab 18.09.“; Rückfrage 1 → 2; Abbrechen ändert nichts; Bestätigen → 2 / 40 / 40 / 3000 €",
    () => {
      seed([JOB_PLAIN], [...L, entry("2026-09-11", "arbeit")]);
      const snap = snapshot();
      open("k-2026-09-14");
      setValue(q("#absence-from"), "2026-09-18");
      setValue(q("#absence-to"), "2026-09-18");
      expect(caseInfo()?.getAttribute("data-mode")).toBe("new");
      expect(caseInfo()?.getAttribute("data-start")).toBe("2026-09-18");
      expect(caseInfo()?.textContent).not.toContain("lückenlos");
      expect(document.body.textContent).not.toContain("lückenlos");
      expect(tid("absence-sick-split")?.getAttribute("data-start")).toBe("2026-09-18");
      click(tid("absence-save"));
      expect(tid("retro-impact-dialog")).not.toBeNull();
      expect(document.body.textContent).not.toContain("lückenlos");
      expect(tid("retro-impact-cases-row")?.getAttribute("data-after")).toBe("2");
      expect(tid("retro-impact-split-totals")?.getAttribute("data-before")).toBe("1/44/29/2175.00");
      expect(tid("retro-impact-split-totals")?.getAttribute("data-after")).toBe("2/40/40/3000.00");
      click(tid("retro-impact-cancel"));
      expect(snapshot()).toBe(snap);
      reload();
      expect(snapshot()).toBe(snap);
      click(tid("absence-save"));
      click(tid("retro-impact-confirm"));
      expect(savedSummary()).toEqual(R(2, 40, 40, "2026-10-02", 3000));
      reload();
      expect(savedSummary()).toEqual(R(2, 40, 40, "2026-10-02", 3000));
    },
  );

  // deferred D-13: G4 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails(
    "Dialog OHNE Haken: Hinweis vor dem Speichern; Rückfrage 1 → 3 mit Vorher/Nachher (Fälle/Tage/bezahlt/€) und Block → Fall; Abbrechen + Neuladen ändern nichts; Bestätigen → 3 / 40 / 40 / 3000 €",
    () => {
      seed([JOB_PLAIN], before);
      const snap = snapshot();
      open("k-2026-09-14");
      setValue(q("#absence-to"), "2026-09-14");
      expect(tid("absence-sick-ambiguous")?.getAttribute("data-boundary")).toBe("ambiguous");
      expect(linkBox()?.checked).toBe(false);
      expect(caseInfo()?.getAttribute("data-mode")).toBe("new");
      expect(caseInfo()?.getAttribute("data-start")).toBe("2026-09-14");
      expect(tid("absence-sick-split")?.getAttribute("data-start")).toBe("2026-09-21");
      click(tid("absence-save"));
      expect(tid("retro-impact-dialog")).not.toBeNull();
      expect(snapshot()).toBe(snap);
      expect(tid("retro-impact-cases-row")?.getAttribute("data-before")).toBe("1");
      expect(tid("retro-impact-cases-row")?.getAttribute("data-after")).toBe("3");
      expect(tid("retro-impact-new-case")?.getAttribute("data-start")).toBe("2026-09-21");
      const totals = tid("retro-impact-split-totals");
      expect(totals?.getAttribute("data-before")).toBe("1/44/29/2175.00");
      expect(totals?.getAttribute("data-after")).toBe("3/40/40/3000.00");
      expect(totals?.textContent).toContain("Krankheitsfälle 1 → 3");
      expect(totals?.textContent).toContain("Krankheitstage 44 → 40");
      expect(totals?.textContent).toContain("bezahlt 29 → 40 Tage");
      const moves = [...document.querySelectorAll('[data-testid="retro-impact-split-move"]')];
      expect(
        moves.map((m) => [
          m.getAttribute("data-from"),
          m.getAttribute("data-to"),
          m.getAttribute("data-days"),
          m.getAttribute("data-from-case"),
          m.getAttribute("data-to-case"),
          m.getAttribute("data-to-new"),
        ]),
      ).toEqual([
        ["2026-09-14", "2026-09-14", "1", "2026-08-03", "2026-09-14", "1"],
        ["2026-09-21", "2026-10-02", "10", "2026-08-03", "2026-09-21", "1"],
      ]);
      expect(moves[1]?.textContent).toBe(
        "21.09.–02.10. (10 Tage): Fall ab 03.08. → neuer Fall ab 21.09.",
      );
      click(tid("retro-impact-cancel"));
      expect(tid("retro-impact-split")).toBeNull();
      expect(snapshot()).toBe(snap);
      reload();
      expect(snapshot()).toBe(snap);
      expect(savedSummary()).toEqual(BEFORE_P2);
      click(tid("absence-save"));
      click(tid("retro-impact-confirm"));
      expect(savedSummary()).toEqual(R(3, 40, 40, "2026-10-02", 3000));
      expect(casesOf(getData().shifts)).toEqual(OFF_CASES);
      reload();
      expect(savedSummary()).toEqual(R(3, 40, 40, "2026-10-02", 3000));
      expect(casesOf(getData().shifts)).toEqual(OFF_CASES);
    },
  );

  // deferred D-13: G4 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails(
    "Dialog MIT Haken: Rückfrage 1 → 2, Vorher/Nachher 1/44/29/2175 → 2/40/39/2925, nur 21.09.–02.10. wechselt; Abbrechen ändert nichts; Bestätigen → 2 / 40 / 39 / 2925 €",
    () => {
      seed([JOB_PLAIN], before);
      const snap = snapshot();
      open("k-2026-09-14");
      setValue(q("#absence-to"), "2026-09-14");
      click(linkBox());
      expect(caseInfo()?.getAttribute("data-mode")).toBe("linked");
      expect(tid("absence-sick-split")?.getAttribute("data-start")).toBe("2026-09-21");
      click(tid("absence-save"));
      expect(tid("retro-impact-cases-row")?.getAttribute("data-after")).toBe("2");
      expect(tid("retro-impact-split-totals")?.getAttribute("data-before")).toBe("1/44/29/2175.00");
      expect(tid("retro-impact-split-totals")?.getAttribute("data-after")).toBe("2/40/39/2925.00");
      const moves = [...document.querySelectorAll('[data-testid="retro-impact-split-move"]')];
      expect(
        moves.map((m) => [m.getAttribute("data-from"), m.getAttribute("data-to-case")]),
      ).toEqual([["2026-09-21", "2026-09-21"]]);
      click(tid("retro-impact-cancel"));
      expect(snapshot()).toBe(snap);
      reload();
      expect(snapshot()).toBe(snap);
      click(tid("absence-save"));
      click(tid("retro-impact-confirm"));
      expect(savedSummary()).toEqual(R(2, 40, 39, "2026-10-02", 2925));
      expect(casesOf(getData().shifts)).toEqual(ON_CASES);
    },
  );

  // deferred D-13: G4 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails(
    "Dialog M5 (11.09. belegt): Rückfrage zeigt jetzt auch Vorher/Nachher 1/45/30/2250 → 2/41/40/3000 und 21.09.–02.10. → neuer Fall",
    () => {
      seed([JOB_PLAIN], [...work, ...sick]);
      open("k-2026-09-14");
      setValue(q("#absence-to"), "2026-09-14");
      click(tid("absence-save"));
      expect(tid("retro-impact-split-totals")?.getAttribute("data-before")).toBe("1/45/30/2250.00");
      expect(tid("retro-impact-split-totals")?.getAttribute("data-after")).toBe("2/41/40/3000.00");
      const moves = [...document.querySelectorAll('[data-testid="retro-impact-split-move"]')];
      expect(moves.map((m) => [m.getAttribute("data-from"), m.getAttribute("data-to")])).toEqual([
        ["2026-09-21", "2026-10-02"],
      ]);
    },
  );

  // deferred D-13: G4 — G5b-FAIL: Anzeige-Elemente fehlen auf Basis (absence-sick-case/-ambiguous/-split, retro-impact-range-row/-cases-row/-split-*).
  it.fails("Ohne Trennung (A, H) keine Trennungs-Box in der Rückfrage", () => {
    seed([JOB_PLAIN], [...work, ...sick]);
    open("k-2026-09-28");
    setValue(q("#absence-to"), "2026-10-05");
    click(tid("absence-save"));
    expect(tid("retro-impact-dialog")).not.toBeNull();
    expect(tid("retro-impact-split")).toBeNull();
    click(tid("retro-impact-cancel"));
    open(undefined, "2026-10-05");
    setValue(q("#absence-to"), "2026-10-09");
    click(tid("absence-save"));
    expect(tid("retro-impact-dialog")).not.toBeNull();
    expect(tid("retro-impact-split")).toBeNull();
  });
});

/**
 * [data] Lib-Fälle von variant-c (planAbsence → shiftsAfterPlan → payroll) als Dialog-Szenarien im
 * echten Store nachgebaut: gleiche Daten, gleiche Erwartung (Fälle / Krank-Tage / bezahlt / letzter
 * bezahlt / €), erscheint eine Rückfrage, wird bestätigt. "mit Haken" = Klick auf das Zuordnungs-
 * Kästchen (Element der variant-c-Oberfläche; fehlt es, scheitert der Test an "element missing").
 */
describe("[data] Lib-Szenarien als Dialog (Speicherergebnis)", () => {
  const before = [...work, ...sick];
  interface Go {
    seedId?: string;
    defaultFrom?: string;
    from?: string;
    to?: string;
    link?: boolean;
  }
  function go(job: Job, shifts: Shift[], o: Go) {
    seed([job], shifts);
    open(o.seedId, o.defaultFrom);
    if (o.from) setValue(q("#absence-from"), o.from);
    if (o.to) setValue(q("#absence-to"), o.to);
    if (o.link) click(linkBox());
    saveConfirm();
    return savedSummary();
  }
  const MID = (shifts: Shift[], to: string, link = false) =>
    go(JOB_PLAIN, shifts, { seedId: "k-2026-09-14", to, link });
  const withoutDay = (shifts: Shift[], ...days: string[]) =>
    shifts.filter((s) => !days.includes(s.date));
  const entry = (date: string, kind: string) =>
    ({ id: `x-${date}`, jobId: "j1", kind, date, ...d5 }) as Shift;
  const pre211 = withoutDay(before, "2026-09-11");

  it("A 28.09.–02.10. → 05.10.: ein Fall, 46 / 30 / 11.09. / 2250 € (JOB_PLAIN)", () => {
    expect(go(JOB_PLAIN, before, { seedId: "k-2026-09-28", to: "2026-10-05" })).toEqual(ONE_A);
  });
  it("B Plan vor 17.08. unbekannt: wie A", () => {
    expect(go(JOB_HISTORY, before, { seedId: "k-2026-09-28", to: "2026-10-05" })).toEqual(ONE_A);
  });
  it("A3 Verkürzen → 01.10.: 1 / 44 / 30 / 11.09. / 2250 €", () => {
    expect(go(JOB_PLAIN, before, { seedId: "k-2026-09-28", to: "2026-10-01" })).toEqual(
      R(1, 44, 30, "2026-09-11", 2250),
    );
  });
  it("H neuer Zeitraum 05.–09.10. ohne Haken: getrennter Fall 2 / 50 / 35 / 09.10. / 2625 €, nichts still dem Fall old zugeordnet", () => {
    expect(go(JOB_PLAIN, before, { defaultFrom: "2026-10-05", to: "2026-10-09" })).toEqual(
      R(2, 50, 35, "2026-10-09", 2625),
    );
    const added = getData().shifts.filter((s) => s.date >= "2026-10-05");
    expect(added.length).toBeGreaterThan(0);
    expect(added.some((s) => s.sickCaseId === "old")).toBe(false);
  });
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("H mit Haken: 1 / 50 / 30 / 11.09. / 2250 €", () => {
    expect(
      go(JOB_PLAIN, before, { defaultFrom: "2026-10-05", to: "2026-10-09", link: true }),
    ).toEqual(R(1, 50, 30, "2026-09-11", 2250));
  });
  // deferred D-13: G5(2) — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 62 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails(
    "C Kalendertage (Block = ganzer Zeitraum) → 05.10.: 1 / 46 / 30 / 11.09. / 2250 €",
    () => {
      const cal = [...work, ...eachDay("2026-08-03", "2026-10-02").map((d) => sickDay(d))];
      expect(go(JOB_PLAIN, cal, { seedId: "k-2026-08-03", to: "2026-10-05" })).toEqual(ONE_A);
    },
  );
  // deferred D-13: G1 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 46 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails(
    "A2 Verschieben 29.09.–06.10. (Mo 28.09. leer) ohne Haken: 2 / 46 / 36 / 06.10. / 2700 €",
    () => {
      expect(
        go(JOB_PLAIN, before, { seedId: "k-2026-09-28", from: "2026-09-29", to: "2026-10-06" }),
      ).toEqual(R(2, 46, 36, "2026-10-06", 2700));
    },
  );
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("A2 mit Haken: 1 / 46 / 30 / 11.09. / 2250 €", () => {
    expect(
      go(JOB_PLAIN, before, {
        seedId: "k-2026-09-28",
        from: "2026-09-29",
        to: "2026-10-06",
        link: true,
      }),
    ).toEqual(R(1, 46, 30, "2026-09-11", 2250));
  });
  // deferred D-13: G1 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 45 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("E 25.09. leer, Block 28.09. → 05.10. ohne Haken: 2 / 45 / 36 / 05.10. / 2700 €", () => {
    expect(
      go(JOB_PLAIN, withoutDay(before, "2026-09-25"), { seedId: "k-2026-09-28", to: "2026-10-05" }),
    ).toEqual(R(2, 45, 36, "2026-10-05", 2700));
  });
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("E mit Haken: 1 / 45 / 30 / 11.09. / 2250 €", () => {
    expect(
      go(JOB_PLAIN, withoutDay(before, "2026-09-25"), {
        seedId: "k-2026-09-28",
        to: "2026-10-05",
        link: true,
      }),
    ).toEqual(R(1, 45, 30, "2026-09-11", 2250));
  });
  // deferred D-13: G1 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 46 Krank-Tage / 15 bezahlt / 2026-08-21 / 1125 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("F Plan an der Grenze unbekannt ohne Haken: 2 / 46 / 21 / 05.10. / 1575 €", () => {
    expect(go(JOB_F, before, { seedId: "k-2026-09-28", to: "2026-10-05" })).toEqual(
      R(2, 46, 21, "2026-10-05", 1575),
    );
  });
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("F mit Haken: 1 / 46 / 15 / 21.08. / 1125 €", () => {
    expect(go(JOB_F, before, { seedId: "k-2026-09-28", to: "2026-10-05", link: true })).toEqual(
      R(1, 46, 15, "2026-08-21", 1125),
    );
  });
  it("G Arbeit 25.09., eigener Fall c2: kein Zusammenführen: 2 / 45 / 36 / 05.10. / 2700 €", () => {
    const g = [
      ...work,
      ...eachDay("2026-08-03", "2026-09-24", true).map((d) => sickDay(d)),
      { id: "w-2026-09-25", jobId: "j1", kind: "arbeit", date: "2026-09-25", ...d5 } as Shift,
      ...eachDay("2026-09-28", "2026-10-02", true).map((d) => sickDay(d, "c2")),
    ];
    expect(go(JOB_PLAIN, g, { seedId: "k-2026-09-28", to: "2026-10-05" })).toEqual(
      R(2, 45, 36, "2026-10-05", 2700),
    );
  });
  it("(a) Nachfolger: neuer Zeitraum 03.–07.08. vor Fall ab 10.08. ohne Haken: 2 Fälle, nicht still zugeordnet", () => {
    const later = [...work, ...eachDay("2026-08-10", "2026-10-02", true).map((d) => sickDay(d))];
    const r = go(JOB_PLAIN, later, { defaultFrom: "2026-08-03", to: "2026-08-07" });
    expect(r.cases).toBe(2);
  });
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails(
    "(a) Nachfolger mit Haken: derselbe Fall ab 03.08.: 1 / 45 / 30 / 11.09. / 2250 €",
    () => {
      const later = [...work, ...eachDay("2026-08-10", "2026-10-02", true).map((d) => sickDay(d))];
      expect(
        go(JOB_PLAIN, later, { defaultFrom: "2026-08-03", to: "2026-08-07", link: true }),
      ).toEqual(R(1, 45, 30, "2026-09-11", 2250));
    },
  );
  // deferred D-13: G1 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 43 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails(
    "Lücke IM Fall durch Verkürzen eines mittleren Blocks (14.–18.09. → 14.–16.09.): nicht automatisch dem Fall old zugeordnet",
    () => {
      MID(before, "2026-09-16");
      const kept = getData().shifts.filter((s) => s.date >= "2026-09-14" && s.date <= "2026-09-16");
      expect(kept.some((s) => s.sickCaseId === "old")).toBe(false);
    },
  );
  it("(c) ≥ 6 leere Tage nie automatisch (Plan nur montags): neuer Fall, nicht old", () => {
    const monOnly = {
      ...JOB_PLAIN,
      week: MON_FRI.map((d, i) => ({ ...d, active: i === 0 })),
    } as unknown as Job;
    const mondays = ["2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28"].map((d) => sickDay(d));
    go(monOnly, mondays, { defaultFrom: "2026-10-05", to: "2026-10-05" });
    const created = getData().shifts.filter((s) => s.date === "2026-10-05");
    expect(created).toHaveLength(1);
    expect(created[0]?.sickCaseId).not.toBe("old");
  });
  it("(c) Gegenprobe: 12.–16.10. nach Fall bis 02.10. (9 leere Tage): 2 / 50 / 35 / 16.10. / 2625 €", () => {
    expect(go(JOB_PLAIN, before, { defaultFrom: "2026-10-12", to: "2026-10-16" })).toEqual(
      R(2, 50, 35, "2026-10-16", 2625),
    );
  });
  it("(d) Nachbar ohne sickCaseId (Bestand/D1) wird nicht angefasst", () => {
    const legacy = [...work, ...sick.map(({ sickCaseId: _drop, ...s }) => s as Shift)];
    go(JOB_PLAIN, legacy, { defaultFrom: "2026-10-05", to: "2026-10-09" });
    const untouched = getData().shifts.filter((s) => s.kind === "krank" && s.date <= "2026-10-02");
    expect(untouched).toHaveLength(45);
    expect(untouched.every((s) => s.sickCaseId === undefined)).toBe(true);
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 41 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails(
    "M5 14.–18.09. → 14.09. (Lücke 15.–20.09. = 6 Tage): getrennt: 2 / 41 / 40 / 02.10. / 3000 €",
    () => {
      expect(MID(before, "2026-09-14")).toEqual(R(2, 41, 40, "2026-10-02", 3000));
    },
  );
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("M5 mit Haken: Haken ändert nichts: 2 / 41 / 40 / 02.10. / 3000 €", () => {
    expect(MID(before, "2026-09-14", true)).toEqual(R(2, 41, 40, "2026-10-02", 3000));
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 41 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails(
    "M6 14.–18.09. → 18.09. (Lücke 12.–17.09. = 6 Tage): 2 / 41 / 41 / 02.10. / 3075 €",
    () => {
      expect(
        go(JOB_PLAIN, before, { seedId: "k-2026-09-14", from: "2026-09-18", to: "2026-09-18" }),
      ).toEqual(R(2, 41, 41, "2026-10-02", 3075));
    },
  );
  // deferred D-13: G1 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 42 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("Regelgrenze 5 Tage (→ 14.–15.09.) ohne Haken: 2 / 42 / 32 / 15.09. / 2400 €", () => {
    expect(MID(before, "2026-09-15")).toEqual(R(2, 42, 32, "2026-09-15", 2400));
  });
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("Regelgrenze 5 Tage mit Haken: 1 / 42 / 30 / 11.09. / 2250 €", () => {
    expect(MID(before, "2026-09-15", true)).toEqual(R(1, 42, 30, "2026-09-11", 2250));
  });
  it("Lücke, die schon VORHER bestand, wird nicht angefasst: 1 / 41 / 30 / 11.09. / 2250 €", () => {
    const holey = before.filter((s) => !(s.date >= "2026-09-14" && s.date <= "2026-09-18"));
    expect(go(JOB_PLAIN, holey, { seedId: "k-2026-09-28", to: "2026-10-05" })).toEqual(
      R(1, 41, 30, "2026-09-11", 2250),
    );
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("t653u OHNE Haken: 3 / 40 / 40 / 02.10. / 3000 €", () => {
    expect(MID(pre211, "2026-09-14")).toEqual(R(3, 40, 40, "2026-10-02", 3000));
  });
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("t653u MIT Haken: 2 / 40 / 39 / 02.10. / 2925 €", () => {
    expect(MID(pre211, "2026-09-14", true)).toEqual(R(2, 40, 39, "2026-10-02", 2925));
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("Arbeit am 17.09. in der Lücke: keine Trennung: 2 / 40 / 30 / 14.09. / 2250 €", () => {
    expect(MID([...pre211, entry("2026-09-17", "arbeit")], "2026-09-14")).toEqual(
      R(2, 40, 30, "2026-09-14", 2250),
    );
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 2 Fall/Fälle / 41 Krank-Tage / 31 bezahlt / 2026-09-21 / 2325 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails(
    "Krank-Tag eines ANDEREN Falls (x) am 21.09. beendet die Lücke nur: 3 / 41 / 40 / 02.10. / 3000 €",
    () => {
      const base = [...work, ...sick]
        .filter((s) => s.date !== "2026-09-21")
        .concat([sickDay("2026-09-21", "x")]);
      expect(MID(base, "2026-09-14")).toEqual(R(3, 41, 40, "2026-10-02", 3000));
    },
  );
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 2 Fall/Fälle / 41 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("N9 Krank-Tag eines anderen Falls (c3) am 12.09.: 4 / 41 / 40 / 02.10. / 3000 €", () => {
    const base = [
      ...pre211,
      { ...entry("2026-09-12", "krank"), sickCaseId: "c3", rate: 15 } as Shift,
    ];
    expect(MID(base, "2026-09-14")).toEqual(R(4, 41, 40, "2026-10-02", 3000));
  });
  // deferred D-13: G1 — G5b-FAIL: Oberfläche fehlt auf Basis (Zuordnungs-Haken absence-sick-link bzw. Rückfrage retro-impact-*).
  it.fails("N9 mit Haken (zu c3): 3 / 41 / 40 / 02.10. / 3000 €", () => {
    const base = [
      ...pre211,
      { ...entry("2026-09-12", "krank"), sickCaseId: "c3", rate: 15 } as Shift,
    ];
    expect(MID(base, "2026-09-14", true)).toEqual(R(3, 41, 40, "2026-10-02", 3000));
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("N10 Arbeit am 12.09.: 3 / 40 / 40 / 02.10. / 3000 €", () => {
    expect(MID([...pre211, entry("2026-09-12", "arbeit")], "2026-09-14")).toEqual(
      R(3, 40, 40, "2026-10-02", 3000),
    );
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("N11 Arbeit am 11.09.: 3 / 40 / 40 / 02.10. / 3000 €", () => {
    expect(MID([...pre211, entry("2026-09-11", "arbeit")], "2026-09-14")).toEqual(
      R(3, 40, 40, "2026-10-02", 3000),
    );
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 40 Krank-Tage / 29 bezahlt / 2026-09-10 / 2175 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails("N12 Arbeit am 11.09., 14.–18.09. → 18.09.: 2 / 40 / 40 / 02.10. / 3000 €", () => {
    expect(
      go(JOB_PLAIN, [...pre211, entry("2026-09-11", "arbeit")], {
        seedId: "k-2026-09-14",
        from: "2026-09-18",
        to: "2026-09-18",
      }),
    ).toEqual(R(2, 40, 40, "2026-10-02", 3000));
  });
  // deferred D-13: G3 — G5b-FAIL: Daten weichen ab: Basis liefert 1 Fall/Fälle / 41 Krank-Tage / 30 bezahlt / 2026-09-11 / 2250 € (variant-c erwartet anderes Tupel, siehe Titel).
  it.fails(
    "U6 früherer Falltag = erster Tag des neuen 6-Tage-Laufs: 2 / 41 / 40 / 02.10. / 3000 €",
    () => {
      const base = withoutDay(before, "2026-09-16", "2026-09-17", "2026-09-18");
      expect(MID(base, "2026-09-14")).toEqual(R(2, 41, 40, "2026-10-02", 3000));
    },
  );
  it("Kurzer neuer Lauf (17.–20.09.), Arbeit 21.09., dahinter bestehende 6-Tage-Lücke: keine Trennung: 1 / 38 / 30 / 11.09. / 2250 €", () => {
    const base = withoutDay(
      before,
      "2026-09-21",
      "2026-09-22",
      "2026-09-23",
      "2026-09-24",
      "2026-09-25",
    ).concat([entry("2026-09-21", "arbeit")]);
    expect(MID(base, "2026-09-16")).toEqual(R(1, 38, 30, "2026-09-11", 2250));
  });
  it("Regression: neuer Fall MITTEN im Fall ohne leere 6 Tage (14.–18.09. → 14.–16.09.): 21.09. bleibt im Fall old", () => {
    MID(before, "2026-09-16");
    expect(getData().shifts.find((s) => s.date === "2026-09-21")?.sickCaseId).toBe("old");
  });
});
