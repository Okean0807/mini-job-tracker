import { describe, expect, it } from "vitest";

import { CROSS_TAB_COLLECTIONS, mergeAppData } from "./cross-tab-merge";
import { EMPTY_DATA } from "./store";
import { sickMonthSignature } from "./sick-confirmation";
import type { AppData, Customer, Job, Project, Settings, Shift } from "./types";

const job = (id: string, name = id): Job => ({ id, name, color: "#000", mode: "flex" });

function data(patch: Partial<AppData> = {}): AppData {
  return { ...EMPTY_DATA, ...patch };
}

const ids = (list: readonly { id: string }[]) => list.map((x) => x.id);

describe("Sammlungen für das Zusammenführen", () => {
  it("deckt jede Listen-Sammlung aus EMPTY_DATA ab (und nur diese)", () => {
    const arrays = Object.entries(EMPTY_DATA)
      .filter(([, value]) => Array.isArray(value))
      .map(([key]) => key)
      .sort();
    expect([...CROSS_TAB_COLLECTIONS].sort()).toEqual(arrays);
  });

  it("führt jede Sammlung zusammen (Eintrag nur bei theirs bleibt, Eintrag nur bei ours kommt dazu)", () => {
    for (const key of CROSS_TAB_COLLECTIONS) {
      const base = data();
      const ours = data({ [key]: [{ id: "o" }] } as Partial<AppData>);
      const theirs = data({ [key]: [{ id: "t" }] } as Partial<AppData>);
      const merged = mergeAppData(base, ours, theirs);
      expect(ids(merged[key] as { id: string }[]), key).toEqual(["t", "o"]);
    }
  });
});

describe("mergeAppData: Listen nach id", () => {
  it("ohne eigene Änderungen ist das Ergebnis genau theirs", () => {
    const base = data({ jobs: [job("a"), job("b")] });
    const theirs = data({
      jobs: [job("b", "B neu"), job("c")],
      settings: { ...EMPTY_DATA.settings, defaultRate: 20 },
    });
    expect(mergeAppData(base, base, theirs)).toEqual(theirs);
    expect(JSON.stringify(mergeAppData(base, base, theirs))).toBe(JSON.stringify(theirs));
  });

  it("übernimmt Hinzufügungen von ours ans Ende, in der Reihenfolge von ours; Reihenfolge sonst von theirs", () => {
    const base = data({ jobs: [job("a")] });
    const ours = data({ jobs: [job("a"), job("o1"), job("o2")] });
    const theirs = data({ jobs: [job("t1"), job("a"), job("t2")] });
    expect(ids(mergeAppData(base, ours, theirs).jobs)).toEqual(["t1", "a", "t2", "o1", "o2"]);
  });

  it("geändert nur bei ours: ours; nur bei theirs: theirs; bei beiden: ours", () => {
    const base = data({ jobs: [job("a", "alt"), job("b", "alt"), job("c", "alt")] });
    const ours = data({ jobs: [job("a", "ours"), job("b", "alt"), job("c", "ours")] });
    const theirs = data({ jobs: [job("a", "alt"), job("b", "theirs"), job("c", "theirs")] });
    expect(mergeAppData(base, ours, theirs).jobs.map((j) => j.name)).toEqual([
      "ours",
      "theirs",
      "ours",
    ]);
  });

  it("gilt als geändert nur bei anderem Inhalt, nicht bei anderer Schlüsselreihenfolge", () => {
    const base = data({ jobs: [{ id: "a", name: "x", color: "#000", mode: "flex" }] });
    const ours = data({ jobs: [{ mode: "flex", color: "#000", name: "x", id: "a" }] });
    const theirs = data({ jobs: [job("a", "theirs")] });
    expect(mergeAppData(base, ours, theirs).jobs[0]?.name).toBe("theirs");
  });

  it("Löschung in ours löscht auch einen von theirs geänderten Eintrag", () => {
    const base = data({ jobs: [job("a", "alt"), job("b")] });
    const ours = data({ jobs: [job("b")] });
    const theirs = data({ jobs: [job("a", "theirs"), job("b")] });
    expect(ids(mergeAppData(base, ours, theirs).jobs)).toEqual(["b"]);
  });

  it("Löschung in theirs ohne Änderung in ours bleibt gelöscht", () => {
    const base = data({ jobs: [job("a"), job("b")] });
    const theirs = data({ jobs: [job("b")] });
    expect(ids(mergeAppData(base, base, theirs).jobs)).toEqual(["b"]);
  });

  it("in theirs gelöscht, aber in ours geändert: der geänderte Eintrag kommt zurück (ans Ende)", () => {
    const base = data({ jobs: [job("a", "alt"), job("b")] });
    const ours = data({ jobs: [job("a", "ours"), job("b")] });
    const theirs = data({ jobs: [job("b")] });
    const merged = mergeAppData(base, ours, theirs).jobs;
    expect(merged.map((j) => `${j.id}:${j.name}`)).toEqual(["b:b", "a:ours"]);
  });

  it("derselbe neue Eintrag in beiden Tabs: ein Eintrag, ours gewinnt, Position von theirs", () => {
    const base = data();
    const ours = data({ jobs: [job("n", "ours")] });
    const theirs = data({ jobs: [job("t"), job("n", "theirs")] });
    expect(mergeAppData(base, ours, theirs).jobs.map((j) => `${j.id}:${j.name}`)).toEqual([
      "t:t",
      "n:ours",
    ]);
  });

  it("behandelt Einträge ohne gültige id nach Inhalt, ohne sie zu verdoppeln", () => {
    const anon = { name: "ohne id" } as unknown as Job;
    const base = data({ jobs: [anon] });
    const merged = mergeAppData(base, base, data({ jobs: [anon, job("t")] }));
    expect(merged.jobs).toHaveLength(2);
    const added = mergeAppData(data(), data({ jobs: [anon] }), data({ jobs: [anon] }));
    expect(added.jobs).toHaveLength(1);
  });

  it("verändert die Eingaben nicht", () => {
    const base = data({ jobs: [job("a")] });
    const ours = data({ jobs: [job("a", "ours"), job("o")] });
    const theirs = data({ jobs: [job("a"), job("t")] });
    const snapshot = JSON.stringify([base, ours, theirs]);
    mergeAppData(base, ours, theirs);
    expect(JSON.stringify([base, ours, theirs])).toBe(snapshot);
  });
});

describe("mergeAppData: Einstellungen und Timer", () => {
  const settings = (patch: Partial<Settings>): Settings => ({ ...EMPTY_DATA.settings, ...patch });

  it("nimmt je Schlüssel ours, wenn ours ihn geändert hat, sonst theirs", () => {
    const base = data({ settings: settings({ defaultRate: 12, monthlyLimit: 538 }) });
    const ours = data({ settings: settings({ defaultRate: 15, monthlyLimit: 538 }) });
    const theirs = data({ settings: settings({ defaultRate: 99, monthlyLimit: 600 }) });
    const merged = mergeAppData(base, ours, theirs).settings;
    expect(merged.defaultRate).toBe(15);
    expect(merged.monthlyLimit).toBe(600);
  });

  it("vergleicht verschachtelte Einstellungen als Ganzes", () => {
    const base = data({ settings: settings({}) });
    const ours = data({
      settings: settings({
        supplements: {
          ...base.settings.supplements,
          night: { enabled: true, mode: "prozent", value: 30 },
        },
      }),
    });
    const theirs = data({
      settings: settings({
        supplements: {
          ...base.settings.supplements,
          sunday: { enabled: true, mode: "prozent", value: 60 },
        },
      }),
    });
    expect(mergeAppData(base, ours, theirs).settings.supplements).toEqual(
      ours.settings.supplements,
    );
  });

  it("übernimmt einen nur bei ours neu gesetzten und einen bei theirs entfernten optionalen Schlüssel richtig", () => {
    const base = data({ settings: settings({ activeJobId: "x" }) });
    const ours = data({ settings: settings({ activeJobId: "x" }) });
    const { activeJobId: _removed, ...withoutActive } = settings({});
    const theirs = data({ settings: withoutActive as Settings });
    expect("activeJobId" in mergeAppData(base, ours, theirs).settings).toBe(false);

    const setByUs = data({ settings: settings({ activeJobId: "n" }) });
    expect(mergeAppData(data(), setByUs, data()).settings.activeJobId).toBe("n");
  });

  it("Timer: ours nur bei Änderung, sonst theirs", () => {
    const running = { startedAt: 1, breakMinutes: 0 };
    const other = { startedAt: 2, breakMinutes: 5 };
    expect(mergeAppData(data(), data({ timer: running }), data({ timer: other })).timer).toEqual(
      running,
    );
    expect(mergeAppData(data(), data(), data({ timer: other })).timer).toEqual(other);
    expect(
      mergeAppData(data({ timer: running }), data({ timer: null }), data({ timer: running })).timer,
    ).toBeNull();
    expect(
      mergeAppData(data({ timer: running }), data({ timer: running }), data({ timer: null })).timer,
    ).toBeNull();
  });
});

describe("mergeAppData: O-2-Bestätigungen je Monat (D-9 b)", () => {
  const day = { start: "09:00", end: "14:00", breakMinutes: 0 };
  const sickJob: Job = {
    id: "jk",
    name: "K",
    color: "#000",
    mode: "fest",
    rate: 15,
    startDate: "2025-01-01",
    week: Array.from({ length: 7 }, () => ({ active: true, ...day })),
  };
  const run = (from: number, n: number): Shift[] =>
    Array.from({ length: n }, (_, i) => {
      const d = new Date(2026, 0, from + i);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { id: `k-${date}`, jobId: "jk", kind: "krank", date, ...day } as Shift;
    });
  const RUN = run(1, 200);
  const withSettings = (shifts: Shift[], extra: Partial<Settings>): AppData =>
    data({ jobs: [sickJob], shifts, settings: { ...EMPTY_DATA.settings, ...extra } });
  const sig = (month: string, shifts: Shift[]) => sickMonthSignature(month, shifts, [sickJob]);

  it("beide Seiten bestätigen verschiedene Monate → beide bleiben", () => {
    const base = withSettings(RUN, {});
    const ours = withSettings(RUN, {
      sickContinuousConfirmations: [{ month: "2026-03", signature: sig("2026-03", RUN) }],
    });
    const theirs = withSettings(RUN, {
      sickContinuousConfirmations: [{ month: "2026-05", signature: sig("2026-05", RUN) }],
    });
    const merged = mergeAppData(base, ours, theirs);
    expect(merged.settings.sickContinuousConfirmations?.map((c) => c.month)).toEqual([
      "2026-03",
      "2026-05",
    ]);
  });

  it("(p) gleicher Monat, verschiedene Signaturen → gewinnt die, die zu den gemergten Einträgen passt", () => {
    const changed = RUN.filter((s) => s.id !== "k-2026-03-10");
    const base = withSettings(RUN, {});
    const oursStale = { month: "2026-03", signature: sig("2026-03", RUN) };
    const theirsFresh = { month: "2026-03", signature: sig("2026-03", changed) };
    expect(oursStale.signature).not.toBe(theirsFresh.signature);
    const ours = withSettings(RUN, { sickContinuousConfirmations: [oursStale] });
    const theirs = withSettings(changed, { sickContinuousConfirmations: [theirsFresh] });
    const merged = mergeAppData(base, ours, theirs);
    expect(merged.settings.sickContinuousConfirmations).toEqual([theirsFresh]);
    // umgekehrt: ours passt zu den gemergten Einträgen → ours
    const mergedBack = mergeAppData(base, theirs, ours);
    expect(mergedBack.shifts.some((s) => s.id === "k-2026-03-10")).toBe(false);
    expect(mergedBack.settings.sickContinuousConfirmations).toEqual([theirsFresh]);
  });

  it("passt keine Signatur → ours (die Prüfung nach dem Merge hebt sie auf)", () => {
    const base = withSettings(RUN, {});
    const a = { month: "2026-03", signature: "1:aaaaaaaa" };
    const b = { month: "2026-03", signature: "1:bbbbbbbb" };
    const merged = mergeAppData(
      base,
      withSettings(RUN, { sickContinuousConfirmations: [a] }),
      withSettings(RUN, { sickContinuousConfirmations: [b] }),
    );
    expect(merged.settings.sickContinuousConfirmations).toEqual([a]);
  });

  it("Entfernen durch ours gilt auch auf theirs; leeres Ergebnis löscht den Schlüssel", () => {
    const c = { month: "2026-03", signature: sig("2026-03", RUN) };
    const base = withSettings(RUN, { sickContinuousConfirmations: [c] });
    const ours = withSettings(RUN, {});
    const merged = mergeAppData(base, ours, base);
    expect("sickContinuousConfirmations" in merged.settings).toBe(false);
  });

  it("aufgehoben-Liste je Monat: Schließen durch ours bleibt, neue Monate von theirs kommen dazu", () => {
    const base = withSettings(RUN, { sickConfirmationsLapsed: ["2026-03"] });
    const ours = withSettings(RUN, {});
    const theirs = withSettings(RUN, { sickConfirmationsLapsed: ["2026-03", "2026-05"] });
    const merged = mergeAppData(base, ours, theirs);
    expect(merged.settings.sickConfirmationsLapsed).toEqual(["2026-05"]);
    const none = mergeAppData(base, ours, base);
    expect("sickConfirmationsLapsed" in none.settings).toBe(false);
  });

  it("ohne Änderungen an den Bestätigungen: Ergebnis = theirs (Bestätigungen und Hinweise)", () => {
    const c = { month: "2026-05", signature: sig("2026-05", RUN) };
    const base = withSettings(RUN, {});
    const theirs = withSettings(RUN, {
      sickContinuousConfirmations: [c],
      sickConfirmationsLapsed: ["2026-03"],
    });
    const merged = mergeAppData(base, withSettings(RUN, {}), theirs);
    expect(merged.settings.sickContinuousConfirmations).toEqual([c]);
    expect(merged.settings.sickConfirmationsLapsed).toEqual(["2026-03"]);
  });
});

describe("mergeAppData: Schichten ohne Job nach dem Zusammenführen (D-15)", () => {
  const J = job("J", "Job J");
  const K = job("K", "Job K");
  const sh = (id: string, jobId: string): Shift =>
    ({
      id,
      jobId,
      kind: "arbeit",
      date: "2026-03-02",
      start: "08:00",
      end: "12:00",
      breakMinutes: 0,
    }) as Shift;

  it("(a) ours löschte J samt Schichten, theirs fügte eine Schicht für J hinzu → J aus base, Schicht bleibt", () => {
    const base = data({ jobs: [J, K], shifts: [sh("s0", "J")] });
    const ours = data({ jobs: [K], shifts: [] });
    const theirs = data({ jobs: [J, K], shifts: [sh("s0", "J"), sh("s1", "J")] });
    const merged = mergeAppData(base, ours, theirs);
    expect(ids(merged.jobs)).toEqual(["K", "J"]);
    expect(merged.jobs.find((j) => j.id === "J")).toEqual(J);
    expect(ids(merged.shifts)).toEqual(["s1"]);
  });

  it("(b) theirs löschte J samt Schichten, ours fügte eine Schicht für J hinzu → J aus ours", () => {
    const J2 = { ...J, name: "J geändert", archived: true };
    const base = data({ jobs: [J2, K], shifts: [sh("s0", "J")] });
    const ours = data({ jobs: [J2, K], shifts: [sh("s0", "J"), sh("s2", "J")] });
    const theirs = data({ jobs: [K], shifts: [] });
    const merged = mergeAppData(base, ours, theirs);
    expect(ids(merged.jobs)).toEqual(["K", "J"]);
    expect(merged.jobs.find((j) => j.id === "J")).toEqual(J2); // unverändert aus ours, inkl. Archiv-Flag
    expect(ids(merged.shifts)).toEqual(["s2"]);
  });

  it("(c) J in ours gelöscht, in theirs keine neue Schicht für J → bleibt gelöscht", () => {
    const base = data({ jobs: [J, K], shifts: [sh("s0", "J"), sh("k0", "K")] });
    const ours = data({ jobs: [K], shifts: [sh("k0", "K")] });
    const theirs = data({ jobs: [J, K], shifts: [sh("s0", "J"), sh("k0", "K"), sh("k1", "K")] });
    const merged = mergeAppData(base, ours, theirs);
    expect(ids(merged.jobs)).toEqual(["K"]);
    expect(ids(merged.shifts)).toEqual(["k0", "k1"]);
  });

  it("(d) Schicht mit Job, das nirgends existiert → unverändert, ohne Ausnahme", () => {
    const base = data({ jobs: [K] });
    const ours = data({ jobs: [K] });
    const theirs = data({ jobs: [K], shifts: [sh("x", "ghost")] });
    const merged = mergeAppData(base, ours, theirs);
    expect(ids(merged.jobs)).toEqual(["K"]);
    expect(ids(merged.shifts)).toEqual(["x"]);
  });

  it("(e) Eingaben werden nicht verändert", () => {
    const base = data({ jobs: [J, K], shifts: [sh("s0", "J")] });
    const ours = data({ jobs: [K], shifts: [] });
    const theirs = data({ jobs: [J, K], shifts: [sh("s0", "J"), sh("s1", "J")] });
    const snap = JSON.stringify([base, ours, theirs]);
    mergeAppData(base, ours, theirs);
    expect(JSON.stringify([base, ours, theirs])).toBe(snap);
  });
});

describe("mergeAppData: Projekte ohne Kunde nach dem Zusammenführen (D-15)", () => {
  const C = { id: "C", name: "Kunde C" } as Customer;
  const D = { id: "D", name: "Kunde D" } as Customer;
  const pr = (id: string, customerId: string): Project => ({ id, customerId, name: id }) as Project;

  it("(a) ours löschte C samt Projekten, theirs fügte ein Projekt für C hinzu → C aus base, Projekt bleibt", () => {
    const base = data({ customers: [C, D], projects: [pr("p0", "C")] });
    const ours = data({ customers: [D], projects: [] });
    const theirs = data({ customers: [C, D], projects: [pr("p0", "C"), pr("p1", "C")] });
    const merged = mergeAppData(base, ours, theirs);
    expect(ids(merged.customers)).toEqual(["D", "C"]);
    expect(merged.customers.find((c) => c.id === "C")).toEqual(C);
    expect(ids(merged.projects)).toEqual(["p1"]);
  });

  it("(b) theirs löschte C samt Projekten, ours fügte ein Projekt für C hinzu → C aus ours, unverändert", () => {
    const C2 = { ...C, name: "C ours" } as Customer;
    const base = data({ customers: [C2, D], projects: [pr("p0", "C")] });
    const ours = data({ customers: [C2, D], projects: [pr("p0", "C"), pr("p2", "C")] });
    const theirs = data({ customers: [D], projects: [] });
    const merged = mergeAppData(base, ours, theirs);
    expect(ids(merged.customers)).toEqual(["D", "C"]);
    expect(merged.customers.find((c) => c.id === "C")).toEqual(C2);
    expect(ids(merged.projects)).toEqual(["p2"]);
  });

  it("(c) C gelöscht, keine neuen Projekte für C → bleibt gelöscht", () => {
    const base = data({ customers: [C, D], projects: [pr("p0", "C"), pr("d0", "D")] });
    const ours = data({ customers: [D], projects: [pr("d0", "D")] });
    const theirs = data({
      customers: [C, D],
      projects: [pr("p0", "C"), pr("d0", "D"), pr("d1", "D")],
    });
    const merged = mergeAppData(base, ours, theirs);
    expect(ids(merged.customers)).toEqual(["D"]);
    expect(ids(merged.projects)).toEqual(["d0", "d1"]);
  });

  it("(d) Projekt mit Kunde, den es nirgends gibt → unverändert, ohne Ausnahme", () => {
    const base = data({ customers: [D] });
    const theirs = data({ customers: [D], projects: [pr("x", "ghost")] });
    const merged = mergeAppData(base, base, theirs);
    expect(ids(merged.customers)).toEqual(["D"]);
    expect(ids(merged.projects)).toEqual(["x"]);
  });

  it("(e) Eingaben werden nicht verändert", () => {
    const base = data({ customers: [C, D], projects: [pr("p0", "C")] });
    const ours = data({ customers: [D], projects: [] });
    const theirs = data({ customers: [C, D], projects: [pr("p0", "C"), pr("p1", "C")] });
    const snap = JSON.stringify([base, ours, theirs]);
    mergeAppData(base, ours, theirs);
    expect(JSON.stringify([base, ours, theirs])).toBe(snap);
  });
});
