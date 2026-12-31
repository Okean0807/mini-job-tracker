import { describe, expect, it } from "vitest";

import { timeTemplates } from "./time-templates";
import { DEFAULT_SETTINGS, type Job, type Shift } from "./types";
import { whatIf, whatIfBasis } from "./what-if";

const usage = (earnings: number, expectedAdditional = 0) => ({
  earnings,
  earningsLimit: 603,
  expectedAdditional,
});
const job = (id: string, extra: Partial<Job> = {}): Job => ({
  id,
  name: id,
  color: "#123456",
  mode: "flex",
  rate: 15,
  ...extra,
});

describe("Was wäre wenn?", () => {
  it("rechnet Stunden × Satz auf den Monatsstand", () => {
    expect(whatIf(usage(300), 15, 4)).toMatchObject({
      extra: 60,
      projected: 360,
      left: 243,
      exceeded: false,
      level: "ok",
    });
  });

  it("genau auf der Grenze ist keine Überschreitung, ein Cent darüber schon", () => {
    expect(whatIf(usage(573), 15, 2)).toMatchObject({ projected: 603, exceeded: false, left: 0 });
    const over = whatIf(usage(573.01), 15, 2);
    expect(over).toMatchObject({ exceeded: true, level: "over", left: 0 });
    expect(over.overBy).toBeCloseTo(0.01);
  });

  it("zählt geplante Einträge des Monats mit", () => {
    expect(whatIf(usage(500, 90), 15, 2)).toMatchObject({
      projected: 620,
      exceeded: true,
      overBy: 17,
      includesPlanned: true,
    });
  });

  it("nimmt nur offene Minijobs: aktiver zuerst, nie Hauptjob oder Archiv", () => {
    const settings = { ...DEFAULT_SETTINGS, activeJobId: "main" };
    const main = job("main", { employmentType: "hauptbeschaeftigung" });
    const old = job("old", { archived: true });
    expect(whatIfBasis({ jobs: [main, old], settings })).toBeNull();
    expect(whatIfBasis({ jobs: [main, old, job("mini")], settings })?.job.id).toBe("mini");
    expect(
      whatIfBasis({
        jobs: [job("a"), job("b", { rate: 17 })],
        settings: { ...settings, activeJobId: "b" },
      }),
    ).toMatchObject({ job: { id: "b" }, rate: 17 });
  });
});

describe("Zuletzt genutzte Zeiten", () => {
  const work = (id: string, date: string, start: string, end: string, jobId = "J"): Shift => ({
    id,
    kind: "arbeit",
    date,
    start,
    end,
    breakMinutes: 0,
    jobId,
  });
  it("verschiedene Zeiten dieses Jobs, neueste zuerst, höchstens drei", () => {
    const shifts = [
      work("1", "2026-09-01", "06:00", "10:00"),
      work("2", "2026-09-02", "07:00", "10:00"),
      work("3", "2026-09-03", "08:00", "12:00"),
      work("4", "2026-09-04", "09:00", "12:00"),
      work("5", "2026-09-05", "08:00", "12:00"),
      work("6", "2026-09-06", "05:00", "12:00", "X"),
    ];
    expect(timeTemplates(shifts, "J").map((x) => x.start)).toEqual(["08:00", "09:00", "07:00"]);
    expect(timeTemplates(shifts, undefined)).toEqual([]);
  });
});
