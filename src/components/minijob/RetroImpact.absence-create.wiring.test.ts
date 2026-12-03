/**
 * T-13a: VERDRAHTUNG des Retro-Guards beim ANLEGEN einer Abwesenheit im AbsenceDialog.
 *
 * Auf der Basis kann das Anlegen über den Dialog keine Auswirkung auf andere Einträge haben (siehe
 * RetroImpact.absence-create.test.ts). Um trotzdem zu belegen, dass der Guard auf dem Anlegen-Pfad
 * hängt (und nicht nur beim Löschen), wird `needsRetroConfirmation` hier ERZWUNGEN (true); alles
 * andere ist echt (Render, Store, retroImpact). Das ist ein Verdrahtungstest, kein Beleg für eine
 * reale Auswirkung. Geprüft: Dialog erscheint, "Abbrechen" speichert nichts, "Bestätigen" speichert
 * genau einmal in einem Schritt (store.applyShiftChanges).
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const applySpy = vi.hoisted(() => ({ fn: vi.fn() }));

vi.mock("@/lib/minijob/retro-impact", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minijob/retro-impact")>();
  return { ...actual, needsRetroConfirmation: () => true };
});
vi.mock("@/lib/minijob/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minijob/store")>();
  applySpy.fn.mockImplementation(actual.applyShiftChanges);
  return { ...actual, applyShiftChanges: applySpy.fn };
});

import { AbsenceDialog } from "./AbsenceDialog";
import { DEMO_SCOPE } from "@/lib/minijob/storage-scope";
import {
  activateScope,
  EMPTY_DATA,
  getData,
  loadFromStorage,
  replaceAll,
  useAppData,
} from "@/lib/minijob/store";
import { DEFAULT_SETTINGS, type Job } from "@/lib/minijob/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const day = { start: "09:00", end: "14:00", breakMinutes: 0 };
const JOB = {
  id: "j1",
  name: "Büro",
  color: "#0d9488",
  mode: "fest",
  employmentType: "minijob",
  rate: 15,
  startDate: "2025-01-01",
  week: [true, true, true, true, true, false, false].map((active) => ({ active, ...day })),
} as unknown as Job;

describe("AbsenceDialog ANLEGEN: Guard ist verdrahtet (erzwungene Auswirkung)", () => {
  let container: HTMLDivElement;
  let root: Root;
  let closed = 0;
  const q = (sel: string) => document.querySelector<HTMLElement>(sel);
  const tid = (id: string) => q(`[data-testid="${id}"]`);
  const click = (el: Element | null) => {
    if (!el) throw new Error("element missing");
    act(() => (el as HTMLElement).click());
  };
  const setValue = (el: HTMLInputElement, value: string) =>
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const snapshot = () => JSON.stringify({ s: getData().shifts, c: getData().settings });

  function Harness() {
    const data = useAppData();
    return createElement(AbsenceDialog, {
      open: true,
      onOpenChange: (open: boolean) => {
        if (!open) closed += 1;
      },
      jobs: data.jobs,
      shifts: data.shifts,
      defaultFrom: "2026-09-07",
      defaultKind: "urlaub",
    });
  }

  beforeEach(() => {
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith("minijob-")) window.localStorage.removeItem(key);
    }
    loadFromStorage();
    act(() => activateScope(DEMO_SCOPE));
    applySpy.fn.mockClear();
    closed = 0;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("Dialog erscheint; Abbrechen speichert nichts; Bestätigen speichert einmal in einem Schritt", () => {
    act(() =>
      replaceAll({
        ...EMPTY_DATA,
        jobs: [JOB],
        shifts: [],
        settings: { ...DEFAULT_SETTINGS, onboarded: true, localDemoMode: true },
      } as never),
    );
    const before = snapshot();
    applySpy.fn.mockClear();
    act(() => root.render(createElement(Harness)));
    setValue(q("#absence-from") as HTMLInputElement, "2026-09-07");
    setValue(q("#absence-to") as HTMLInputElement, "2026-09-08");

    click(tid("absence-save")); // (a) Rückfrage erscheint
    expect(tid("retro-impact-dialog")).not.toBeNull();
    expect(applySpy.fn).not.toHaveBeenCalled();
    expect(snapshot()).toBe(before);

    click(tid("retro-impact-cancel")); // (b) Abbrechen: nichts gespeichert, Dialog bleibt offen
    expect(tid("retro-impact-dialog")).toBeNull();
    expect(applySpy.fn).not.toHaveBeenCalled();
    expect(snapshot()).toBe(before);
    expect(closed).toBe(0);

    click(tid("absence-save")); // (c) Bestätigen: ein Schritt
    click(tid("retro-impact-confirm"));
    expect(applySpy.fn).toHaveBeenCalledTimes(1);
    const [removeIds, upserts] = applySpy.fn.mock.calls[0]!;
    expect(removeIds).toEqual([]);
    expect((upserts as { date: string }[]).map((s) => s.date)).toEqual([
      "2026-09-07",
      "2026-09-08",
    ]);
    expect(
      getData()
        .shifts.map((s) => s.date)
        .sort(),
    ).toEqual(["2026-09-07", "2026-09-08"]);
    expect(closed).toBe(1);
  });
});
