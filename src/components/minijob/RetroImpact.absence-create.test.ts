/**
 * T-13a: Retro-Guard beim ANLEGEN einer Abwesenheit im AbsenceDialog (Basis main #158).
 *
 * Befund (Code): Der Dialog legt Abwesenheiten nur an Planarbeitstagen an (`absencePlanDay`,
 * dieselbe Plan-Quelle wie `isRegularWorkday` der Payroll). Ein neuer Eintrag kann die Bewertung
 * ANDERER Einträge nur über `continuousSickCase` ändern (Kettenanfang). Dort endet die Kette an
 * jedem leeren Planarbeitstag; ein Eintrag (Urlaub/Krank mit eigener Fall-ID/frei/sonstige) auf
 * einem Planarbeitstag beendet sie am selben Tag (nur das Flag `ambiguous`, kein Betrag, nicht Teil
 * der Bestätigungs-Signatur). Urlaubsentgelt nutzt nur "arbeit" für den 13-Wochen-Durchschnitt.
 * Folge: Anlegen über den Dialog verändert weder Beträge noch Signatur einer bestätigten Kette.
 * Hier: (1) das als Invariante über viele Positionen/Arten (retroImpact leer, Bestätigung bleibt
 * gültig), (2) Verhalten im gerenderten Dialog: kein Rückfrage-Dialog, sofort gespeichert,
 * Bestätigung bleibt. Die Verdrahtung des Guards selbst (Dialog bei Auswirkung) ist in
 * RetroImpact.absence-create.wiring.test.ts mit erzwungener Auswirkung getestet.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AbsenceDialog } from "./AbsenceDialog";
import { planAbsenceEdit } from "@/lib/minijob/absence-plan";
import { isoDate } from "@/lib/minijob/calc";
import { retroImpact } from "@/lib/minijob/retro-impact";
import { currentSickConfirmations, withSickConfirmations } from "@/lib/minijob/sick-confirmation";
import { DEMO_SCOPE } from "@/lib/minijob/storage-scope";
import {
  activateScope,
  EMPTY_DATA,
  getData,
  loadFromStorage,
  replaceAll,
  useAppData,
} from "@/lib/minijob/store";
import { DEFAULT_SETTINGS, type Job, type Shift } from "@/lib/minijob/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const day = { start: "09:00", end: "14:00", breakMinutes: 0 };
const MON_FRI = [true, true, true, true, true, false, false].map((active) => ({ active, ...day }));
const ALL_DAYS = Array.from({ length: 7 }, () => ({ active: true, ...day }));
/** Plan bis 31.12.2026 Mo–Fr, ab 01.01.2027 alle Tage (wie RetroImpact.write-paths). */
const JOB = {
  id: "j1",
  name: "Büro",
  color: "#0d9488",
  mode: "fest",
  employmentType: "minijob",
  rate: 15,
  startDate: "2025-01-01",
  week: ALL_DAYS,
  weekHistory: [{ effectiveFrom: "2027-01-01", week: MON_FRI }],
} as unknown as Job;

const shiftRange = (from: string, to: string, kind: Shift["kind"], prefix: string): Shift[] => {
  const out: Shift[] = [];
  const d = new Date(from + "T12:00:00");
  const end = new Date(to + "T12:00:00");
  for (; d <= end; d.setDate(d.getDate() + 1)) {
    if (d.getDay() >= 1 && d.getDay() <= 5) {
      const date = isoDate(d);
      out.push({ id: `${prefix}-${date}`, jobId: "j1", kind, date, ...day } as Shift);
    }
  }
  return out;
};
/** Unverknüpfte Kette Mo–Fr 02.11.–31.12.2026; Dezember per O-2 bestätigt. */
const CHAIN = shiftRange("2026-11-02", "2026-12-31", "krank", "k");
const CONF = withSickConfirmations(undefined, ["2026-12"], CHAIN, [JOB]);
const settingsFor = () => ({ sickContinuousConfirmations: CONF });

const add = (date: string, n: number) => {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + n);
  return isoDate(d);
};

describe("Fixture", () => {
  it("Dezember ist bestätigt (Signatur vorhanden)", () => {
    expect(CONF.map((c) => c.month)).toEqual(["2026-12"]);
  });
});

describe("Invariante: Anlegen über den Dialog-Plan ändert die bestätigte Kette nicht", () => {
  it("alle Arten × Positionen vor, in und hinter der Kette: retroImpact leer, Bestätigung bleibt", () => {
    const positions = [
      ["2026-10-26", "2026-10-30"], // direkt davor
      ["2026-10-12", "2026-10-16"], // weiter davor
      ["2026-11-02", "2026-11-06"], // in der Kette (belegt → nichts angelegt)
      ["2026-12-28", "2026-12-31"], // am Ende (belegt)
      ["2027-01-04", "2027-01-08"], // dahinter (Plan 2027: alle Tage)
      ["2027-01-01", "2027-01-03"], // dahinter, direkt anschließend
    ];
    let created = 0;
    for (const [from, to] of positions) {
      for (const kind of ["urlaub", "krank", "frei", "sonstige"] as const) {
        const plan = planAbsenceEdit({
          job: JOB,
          kind,
          from: from!,
          to: to!,
          bundesland: "BE",
          existing: CHAIN,
        });
        created += plan.created.length;
        const after = [...CHAIN, ...plan.created];
        const impact = retroImpact(
          CHAIN,
          after,
          [JOB],
          { ...DEFAULT_SETTINGS, ...settingsFor() },
          plan.created.map((s) => s.id),
        );
        expect(impact, `${kind} ${from}–${to}`).toEqual({ months: [], lapsedMonths: [] });
        expect(currentSickConfirmations(CONF, after, [JOB])).toEqual(CONF);
      }
    }
    expect(created).toBeGreaterThan(0); // die Positionen legen tatsächlich Einträge an
  });

  it("der Plan legt nur Planarbeitstage an (Sa/So 2026 nie): Grundlage der Invariante", () => {
    const plan = planAbsenceEdit({
      job: JOB,
      kind: "urlaub",
      from: "2026-10-24",
      to: "2026-10-25", // Sa/So, laut Plan 2026 frei
      bundesland: "BE",
      existing: CHAIN,
    });
    expect(plan.created).toEqual([]);
  });
});

describe("AbsenceDialog: Anlegen ohne Auswirkung auf die bestätigte Kette", () => {
  let container: HTMLDivElement;
  let root: Root;
  let closed = 0;
  const q = (sel: string) => document.querySelector<HTMLElement>(sel);
  const tid = (id: string) => q(`[data-testid="${id}"]`);
  const setValue = (el: HTMLInputElement, value: string) =>
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });

  function Harness() {
    const data = useAppData();
    return createElement(AbsenceDialog, {
      open: true,
      onOpenChange: (open: boolean) => {
        if (!open) closed += 1;
      },
      jobs: data.jobs,
      shifts: data.shifts,
      defaultFrom: "2026-10-26",
      defaultKind: "krank",
    });
  }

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

  it("Krank 26.–30.10. vor der bestätigten Kette: keine Rückfrage, gespeichert, Bestätigung bleibt", () => {
    act(() =>
      replaceAll({
        ...EMPTY_DATA,
        jobs: [JOB],
        shifts: CHAIN,
        settings: {
          ...DEFAULT_SETTINGS,
          onboarded: true,
          localDemoMode: true,
          ...settingsFor(),
        },
      } as never),
    );
    expect(getData().settings.sickContinuousConfirmations).toEqual(CONF);
    act(() => root.render(createElement(Harness)));
    setValue(q("#absence-from") as HTMLInputElement, "2026-10-26");
    setValue(q("#absence-to") as HTMLInputElement, add("2026-10-26", 4));
    act(() => (tid("absence-save") as HTMLElement).click());

    expect(tid("retro-impact-dialog")).toBeNull();
    expect(closed).toBe(1);
    const added = getData()
      .shifts.filter((s) => s.date >= "2026-10-26" && s.date <= "2026-10-30")
      .map((s) => s.date)
      .sort();
    expect(added).toEqual(["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30"]);
    expect(getData().settings.sickContinuousConfirmations).toEqual(CONF);
    expect(getData().settings.sickConfirmationsLapsed).toBeUndefined();
  });
});
