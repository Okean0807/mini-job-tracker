/**
 * T-21 (BL-11): Bei Job-Filter und «unbestimmt» (R5, ohne O4) erklärt ein Hinweis, dass alle Minijobs geprüft werden.
 * O4 hat Vorrang (nur der O4-Hinweis). Karte + Export (PDF/XLSX-Zeilen).
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AnnualReportCard } from "./AnnualReportCard";
import { tl } from "@/lib/i18n";
import { buildAnnualReport, withAllJobsO4 } from "@/lib/minijob/annual";
import { annualO4Lines, annualO4Rows } from "@/lib/minijob/annual-export";
import { makeResolver } from "@/lib/minijob/resolve";
import { DEFAULT_SETTINGS, type Job, type Shift } from "@/lib/minijob/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const settings = { ...DEFAULT_SETTINGS, limitAuto: true };
const job = (id: string, employmentType: NonNullable<Job["employmentType"]>, startDate?: string) =>
  ({
    id,
    name: id,
    color: "#000",
    mode: "flex",
    rate: 20,
    employmentType,
    startDate,
  }) as Job;
const shift = (id: string, jobId: string, date: string, kind: Shift["kind"] = "arbeit"): Shift => ({
  id,
  jobId,
  kind,
  date,
  start: "08:00",
  end: "12:00",
  breakMinutes: 0,
});

// «unbestimmt»: zweiter Minijob nur mit Krank-Eintrag ohne bekannten Beginn (unsichere Bezahlung).
const U_JOBS = [
  job("hb", "hauptbeschaeftigung", "2026-01-01"),
  job("a", "minijob", "2026-01-01"),
  job("b", "minijob"),
];
const U_SHIFTS = [shift("a3", "a", "2026-03-10"), shift("b3", "b", "2026-03-11", "krank")];
// O4: beide Minijobs im März aktiv.
const O_JOBS = [
  job("hb", "hauptbeschaeftigung", "2026-01-01"),
  job("a", "minijob", "2026-01-01"),
  job("b", "minijob", "2026-01-01"),
];
const O_SHIFTS = [shift("a3", "a", "2026-03-10"), shift("b3", "b", "2026-03-11")];
// O4 UND «unbestimmt» im selben Jahr: dritter Minijob nur mit unsicherer Bezahlung (Mai).
const OU_JOBS = [...O_JOBS, job("c", "minijob")];
const OU_SHIFTS = [
  ...O_SHIFTS,
  shift("a5", "a", "2026-05-11"),
  shift("c5", "c", "2026-05-12", "krank"),
];

function report(jobs: Job[], shifts: Shift[], filterActive: boolean) {
  const resolve = makeResolver(jobs, settings);
  const shown = filterActive ? shifts.filter((s) => s.jobId === "a") : shifts;
  return withAllJobsO4(
    buildAnnualReport(shown, jobs, settings, 2026, resolve),
    jobs,
    shifts,
    filterActive,
  );
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`);
const NOTE = tl("de", "limit.o4UncertainFilterNote");
const O4_NOTE = tl("de", "limit.multipleMinijobsFilterNote");
const draw = (r: ReturnType<typeof report>) =>
  act(() => root.render(createElement(AnnualReportCard, { report: r })));

describe("Filter-Hinweis für «unbestimmt»", () => {
  it("(a) Filter + unbestimmt ohne O4: neuer Hinweis, kein O4-Hinweis", () => {
    const r = report(U_JOBS, U_SHIFTS, true);
    expect(r.multipleMinijobs).toBe(false);
    expect(r.o4UncertainMonths).toEqual(["2026-03"]);
    draw(r);
    expect(q("annual-o4-uncertain-filter-note")?.textContent).toBe(NOTE);
    expect(NOTE).toBe(
      "Hinweis trotz Filter: Ob die Minijob-Grenze gilt, ist nicht bestimmbar – geprüft werden alle Minijobs, nicht nur der gewählte Job.",
    );
    expect(q("annual-o4-filter-note")).toBeNull();
    expect(container.textContent).not.toContain(O4_NOTE);
  });

  it("(b) Filter + O4: nur der O4-Hinweis", () => {
    const r = report(O_JOBS, O_SHIFTS, true);
    expect(r.multipleMinijobs).toBe(true);
    expect(r.o4UncertainFromAllJobs).toBeFalsy();
    draw(r);
    expect(q("annual-o4-filter-note")?.textContent).toBe(O4_NOTE);
    expect(q("annual-o4-uncertain-filter-note")).toBeNull();
    expect(container.textContent).not.toContain(NOTE);
  });

  it("(b2) Filter + O4 und zugleich unbestimmte Monate: weiter nur der O4-Hinweis", () => {
    const r = report(OU_JOBS, OU_SHIFTS, true);
    expect(r.multipleMinijobs).toBe(true);
    expect(r.o4UncertainMonths?.length).toBeGreaterThan(0);
    expect(r.o4UncertainFromAllJobs).toBeFalsy();
    draw(r);
    expect(q("annual-o4-filter-note")?.textContent).toBe(O4_NOTE);
    expect(container.textContent).not.toContain(NOTE);
    expect(annualO4Lines(r)).not.toContain(NOTE);
  });

  it("(c) ohne Filter + unbestimmt: kein neuer Hinweis (aber der R5-Block bleibt)", () => {
    const r = report(U_JOBS, U_SHIFTS, false);
    expect(r.o4UncertainMonths).toEqual(["2026-03"]);
    draw(r);
    expect(q("annual-o4-uncertain")).not.toBeNull();
    expect(q("annual-o4-uncertain-filter-note")).toBeNull();
    expect(container.textContent).not.toContain(NOTE);
  });

  it("(d) Export: Zeile nur bei Filter + unbestimmt ohne O4", () => {
    const filtered = annualO4Rows(report(U_JOBS, U_SHIFTS, true));
    expect(filtered.map((row) => row.text)).toContain(NOTE);
    expect(annualO4Lines(report(U_JOBS, U_SHIFTS, false))).not.toContain(NOTE);
    const o4 = annualO4Lines(report(O_JOBS, O_SHIFTS, true));
    expect(o4).toContain(O4_NOTE);
    expect(o4).not.toContain(NOTE);
  });
});
