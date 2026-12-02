import { describe, expect, it } from "vitest";

import { CROSS_TAB_COLLECTIONS, mergeAppData } from "./cross-tab-merge";
import { EMPTY_DATA } from "./store";
import type { AppData, Job, Settings } from "./types";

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
