/** v2.0.1 (T-61): Befunde des Produktionslaufs von v2.0.0, geprüft mit ECHTEM Store. */
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ children }: { children?: unknown }) => children,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({ status: "signed_out", session: null }),
}));

import { tl } from "@/lib/i18n";
import { formatEuro } from "@/lib/minijob/calc";
import { emptyJobDraft, loadOnboardingDraft, saveOnboardingDraft } from "@/lib/minijob/onboarding-draft";
import { repeatPlan } from "@/lib/minijob/repeat-shift";
import { getActiveScope, getData, updateSettings, useAppData } from "@/lib/minijob/store";
import type { Job, Lang, Shift } from "@/lib/minijob/types";
import { WIZARD_STEP_COUNT, WIZARD_STEP_INDEX } from "@/lib/minijob/wizard-flow";
import { Route as SettingsRoute } from "@/routes/einstellungen";

import {
  click,
  has,
  open as openShift,
  q,
  save,
  setValue,
  setup,
  teardown,
  work,
} from "./entry-test-harness";
import { JobDialog } from "./JobDialog";
import { OnboardingWizard } from "./OnboardingWizard";

const LANGS: Lang[] = ["de", "en", "ru", "tr", "pl"];
const OLD_WORDS = /test ?modus|testdaten|test ?mode|test data|тестов|test modu|testow/i;
const SettingsPage = (SettingsRoute as unknown as { options: { component: ComponentType } }).options
  .component;
const byId = (id: string) => `[data-testid="${id}"]`;
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ");

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  teardown();
  vi.useRealTimers();
});

function Wizard() {
  return createElement(OnboardingWizard, { settings: useAppData().settings, onDone: () => {} });
}
const mount = (component: ComponentType) => act(() => root.render(createElement(component)));

function wizardAt(step: number) {
  setup({ jobs: [], settings: { onboarded: false, localDemoMode: true } });
  saveOnboardingDraft({ step, job: { ...emptyJobDraft(15), name: "Café" } });
  expect(loadOnboardingDraft()?.step).toBe(step);
  mount(Wizard);
}
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;

describe("1/3 · Assistent: Stundenlohn", () => {
  it.each(["0", "-5", ""])(
    "„%s“ sperrt Weiter und zeigt den Fehler; ein gültiger Satz hebt beides auf",
    (bad) => {
      wizardAt(WIZARD_STEP_INDEX.job);
      const next = () => button(tl("de", "action.next"));
      expect(has(byId("wizard-rate-error"))).toBe(false);
      setValue(q<HTMLInputElement>("#ob-rate"), bad);
      expect(q(byId("wizard-rate-error")).textContent).toBe(tl("de", "wiz.rate.errorPositive"));
      expect(next().disabled).toBe(true);
      click(next());
      expect(has("#ob-rate")).toBe(true);

      setValue(q<HTMLInputElement>("#ob-rate"), "15");
      expect(has(byId("wizard-rate-error"))).toBe(false);
      expect(next().disabled).toBe(false);
      click(next());
      expect(has("#ob-rate")).toBe(false);
      click(button(tl("de", "action.finish")));
      expect(getData().settings.defaultRate).toBe(15);
      expect(getData().jobs[0]?.rate).toBe(15);
    },
  );

  it("fortgesetzter Entwurf mit Satz 0 führt zurück zum Job-Schritt", () => {
    setup({ jobs: [], settings: { onboarded: false, localDemoMode: true, defaultRate: 0 } });
    saveOnboardingDraft({
      step: WIZARD_STEP_INDEX.data,
      job: { ...emptyJobDraft(0), name: "Café" },
    });
    mount(Wizard);
    expect(button(tl("de", "action.finish"))).toBeUndefined();
    expect(getData().settings.onboarded).toBe(false);
    expect(getData().jobs).toEqual([]);
    expect(has(byId("wizard-rate-error"))).toBe(true);
  });
});

describe("Testmodus heißt Lokalmodus", () => {
  it.each(LANGS)("%s: Assistent und Mehr nennen keinen Testmodus", (language) => {
    setup({ jobs: [], settings: { onboarded: false, language } });
    for (let step = 0; step < WIZARD_STEP_COUNT; step += 1) {
      act(() => root.render(null));
      saveOnboardingDraft({ step, job: { ...emptyJobDraft(15), name: "Café" } });
      mount(Wizard);
      expect(host.textContent).not.toMatch(OLD_WORDS);
    }
    act(() => root.render(null));
    mount(SettingsPage);
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs.length).toBeGreaterThan(2);
    for (const tab of tabs) {
      act(() => {
        tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      });
      expect(host.textContent).not.toMatch(OLD_WORDS);
    }
  });
});

describe("2 · Alle lokalen Daten löschen", () => {
  it("fragt im AlertDialog nach; Abbrechen behält, Bestätigen leert den Bestand", () => {
    setup({ shifts: [work({ id: "x", start: "08:00", end: "12:00" })] });
    mount(SettingsPage);
    const btn = byId("clear-local-data-btn");
    const dialog = byId("clear-local-data-dialog");
    click(q(btn));
    expect(q(dialog).getAttribute("role")).toBe("alertdialog");
    expect(q(dialog).textContent).toContain(tl("de", "local.clear.body"));
    expect(q(dialog).textContent).toContain(tl("de", "local.clear.cloud"));
    click(q(byId("clear-local-data-dialog-cancel")));
    expect(getData().shifts).toHaveLength(1);

    click(q(btn));
    click(q(byId("clear-local-data-dialog-ok")));
    expect(getData().shifts).toEqual([]);
    expect(getData().jobs).toEqual([]);
    expect(getData().settings.onboarded).toBe(false);
    expect(getActiveScope().kind).toBe("guest");
  });
});

describe("3 · Fehlermeldungen verschwinden bei der Korrektur", () => {
  it("Eintrag: eine zu lange Pause ist gemeldet, bis Pause ODER Ende stimmt", () => {
    setup();
    const pause = () => q<HTMLInputElement>("#pause");
    const error = byId("entry-field-error");
    for (const fix of [
      () => setValue(pause(), "15"),
      () => click(q(byId("pause-chip-0"))),
      () => setValue(q<HTMLInputElement>("#bis"), "18:00"),
    ]) {
      openShift();
      setValue(q<HTMLInputElement>("#von"), "08:00");
      setValue(q<HTMLInputElement>("#bis"), "09:00");
      setValue(pause(), "90");
      save();
      expect(q(error).textContent).toContain(tl("de", "entry.errBreakTooLong"));
      fix();
      expect(has(error)).toBe(false);
    }
  });

  it("Job: fehlender Name steht am Feld und verschwindet beim Tippen", () => {
    setup();
    act(() =>
      root.render(
        createElement(JobDialog, {
          open: true,
          onOpenChange: () => {},
          job: null as Job | null,
          defaultRate: 15,
        }),
      ),
    );
    click(q(byId("job-save")));
    expect(q(byId("job-name-error")).textContent).toBe(tl("de", "job.errorName"));
    setValue(q<HTMLInputElement>("#job-name"), "Café");
    expect(has(byId("job-name-error"))).toBe(false);
  });
});

describe("4 · Monatsgrenze vor dem Speichern", () => {
  const JOBS: Job[] = [
    { id: "j1", name: "Café", color: "#0d9488", mode: "flex", employmentType: "minijob", rate: 15 },
  ];
  const nine = (month: string): Shift[] =>
    Array.from({ length: 9 }, (_, i) =>
      work({
        id: `w${i}`,
        date: `${month}-0${i + 1}`,
        start: "08:00",
        end: "12:00",
        breakMinutes: 0,
        rate: 15,
      }),
    );
  const fill = (end: string) => {
    setValue(q<HTMLInputElement>("#von"), "08:00");
    setValue(q<HTMLInputElement>("#bis"), end);
  };
  const warning = byId("entry-limit-warning");

  it.each([
    ["2026-12", "12:12", "12:13", 603],
    ["2027-01", "14:12", "14:13", 633],
  ] as const)(
    "%s: 540 € + Eintrag, Warnung erst über der Grenze, Speichern bleibt möglich",
    (month, atLimit, over, limit) => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${month}-20T12:00:00`) });
      setup({ jobs: JOBS, shifts: nine(month) });
      openShift(null, `${month}-20`);
      fill(atLimit);
      expect(has(warning)).toBe(false);
      fill(over);
      expect(norm(q(warning).textContent)).toContain(norm(formatEuro(limit)));
      save();
      expect(getData().shifts).toHaveLength(10);
    },
  );

  it("Bearbeiten zählt den Eintrag nur einmal; Krank löst nichts aus", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T12:00:00") });
    setup({ jobs: JOBS, shifts: nine("2026-12") });
    openShift("w0", "2026-12-01");
    fill("16:00");
    expect(has(warning)).toBe(false);
    fill("16:30");
    expect(norm(q(warning).textContent)).toContain(norm(formatEuro(607.5)));
    click(q('[data-kind="krank"]'));
    expect(has(warning)).toBe(false);
  });
});

describe("5 · Heute wiederholen", () => {
  const JOBS: Job[] = [{ id: "j1", name: "Café", color: "#0d9488", mode: "flex", rate: 15 }];
  const plan = (today: string, extra: Partial<Shift>) => {
    setup({
      jobs: JOBS,
      shifts: [work({ id: "l", start: "08:00", end: "12:30", date: "2026-12-30", ...extra })],
    });
    return repeatPlan(getData(), today)!;
  };

  it("übernimmt erhöhten Satz und Überstundenzuschlag der letzten Schicht", () => {
    const raised = plan("2026-12-31", { rate: 22.5, overtime: true });
    expect(raised.shift).toMatchObject({ rate: 22.5, overtime: true });
    expect(plan("2026-12-31", { rate: 22.5 }).shift.overtime).toBeUndefined();
    expect(plan("2026-12-31", { rate: 22.5 }).earnings).toBe(90);
  });

  it("ein Satz unter dem neuen Mindestlohn (Jahreswechsel) weicht dem höheren Jobsatz", () => {
    expect(plan("2027-01-01", { rate: 13.9 }).shift.rate).toBe(15);
    expect(plan("2026-12-31", { rate: 13.9 }).shift.rate).toBe(13.9);
  });
});

describe("6 · Pause vorbelegt", () => {
  it("letzte Pause des Nutzers, ohne Historie 30", () => {
    setup();
    openShift();
    expect(q<HTMLInputElement>("#pause").value).toBe("30");
    teardown();
    setup({
      shifts: [
        work({ id: "a", start: "08:00", end: "12:00", breakMinutes: 0, date: "2026-09-10" }),
        work({
          id: "b",
          start: "08:00",
          end: "14:00",
          breakMinutes: 45,
          date: "2026-09-22",
          jobId: "alt",
        }),
      ],
    });
    openShift();
    expect(q<HTMLInputElement>("#pause").value).toBe("0");
    expect(q(byId("pause-chip-0")).getAttribute("aria-pressed")).toBe("true");
  });

  it("neuer Job ohne Einträge: letzte Pause überhaupt", () => {
    setup({
      shifts: [work({ id: "b", start: "08:00", end: "14:00", breakMinutes: 45, jobId: "alt" })],
    });
    openShift();
    expect(q(byId("pause-chip-45")).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("Einstellungen: Hinweis zum Satz unter Mindestlohn", () => {
  it("verschwindet schon beim Tippen", () => {
    setup();
    act(() => updateSettings({ defaultRate: 5 }));
    mount(SettingsPage);
    expect(has(byId("default-rate-below-minimum"))).toBe(true);
    setValue(q<HTMLInputElement>("#std-lohn"), "20");
    expect(has(byId("default-rate-below-minimum"))).toBe(false);
  });
});
