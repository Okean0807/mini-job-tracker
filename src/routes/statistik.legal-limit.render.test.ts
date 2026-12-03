/**
 * Render-Test (react-dom/client + act, happy-dom) der Statistik-Seite – S3 / B4 + S4 IA.
 *
 * Prüft am echten Aufrufort (StatsPage), dass die rechtliche Minijob-Jahresgrenze
 * (Jahr-Karte „Jahresgrenze“) bei jedem Job-Filter gleich bleibt, während
 * Jahresverdienst/-stunden weiter gefiltert werden. Bericht-Tab entfällt (S4 C1);
 * Jahresbericht-Export bleibt gefiltert (Entscheidung a).
 */
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppData } from "@/lib/minijob/types";

const state = vi.hoisted(() => ({ data: null as unknown }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ children }: { children?: unknown }) => children,
}));

// Export-Aufrufe beobachten (Entscheidung (a): Export bleibt vollständig gefiltert).
vi.mock("@/lib/minijob/annual-export", () => ({
  exportAnnualPdf: vi.fn(),
  exportAnnualXlsx: vi.fn(),
}));

vi.mock("@/lib/minijob/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minijob/store")>();
  return { ...actual, useAppData: () => state.data };
});

import { tl } from "@/lib/i18n";
import { buildAnnualReport, withAllJobsO4 } from "@/lib/minijob/annual";
import { exportAnnualPdf, exportAnnualXlsx } from "@/lib/minijob/annual-export";
import { formatEuro } from "@/lib/minijob/calc";
import { makeResolver } from "@/lib/minijob/resolve";
import { Route } from "./statistik";
import {
  B4_JOBS,
  B4_SETTINGS,
  B4_SHIFTS,
  HB,
  KF,
  LEGACY,
  MJ_A,
  MJ_B,
  SE,
  SHIFTS_HB,
  work,
} from "@/lib/minijob/__fixtures__/stats-legal-limit";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const StatsPage = (Route as unknown as { options: { component: ComponentType } }).options.component;
const t = (key: string, vars?: Record<string, string | number>) => tl("de", key, vars);
const norm = (s: string) => s.replace(/\u00a0/g, " ");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let container: HTMLDivElement;
let root: Root;

function setData(partial: Partial<AppData>) {
  state.data = {
    shifts: B4_SHIFTS,
    jobs: B4_JOBS,
    payments: [],
    objects: [],
    settings: B4_SETTINGS,
    ...partial,
  };
}

function render() {
  act(() => {
    root.render(createElement(StatsPage));
  });
}

const text = () => norm(container.textContent ?? "");

function clickButton(label: string) {
  const btn = [...container.querySelectorAll("button")].find(
    (b) => norm(b.textContent ?? "").trim() === label,
  );
  if (!btn) throw new Error(`Button ${label} fehlt`);
  act(() => {
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function openTab(label: string) {
  const tab = [...container.querySelectorAll('[role="tab"]')].find(
    (b) => norm(b.textContent ?? "").trim() === label,
  ) as HTMLElement | undefined;
  if (!tab) throw new Error(`Tab ${label} fehlt`);
  act(() => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    tab.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
  });
  expect(tab.getAttribute("aria-selected")).toBe("true");
}

/** Jahr-Periode: „Jahresgrenze“-Karte (Prozent + Grenze) und Jahresverdienst. */
function readYearKpis() {
  const s = text();
  const limit = s.match(new RegExp(`${esc(t("stats.card.yearLimit"))}\\s*(\\d+) %`));
  const hint = s.includes(t("stats.card.yearLimitHint", { amount: norm(formatEuro(7236)) }));
  const earn = s.match(new RegExp(`${esc(t("stats.card.yearEarnings"))}\\s*([\\d.,]+ €)`));
  const o4Warning = new RegExp(
    `${esc(t("stats.card.yearLimit"))}\\s*—\\s*${esc(t("limit.multipleMinijobs"))}`,
  ).test(s);
  return {
    limitPct: limit?.[1] ?? null,
    limitHint: hint,
    yearEarnings: earn?.[1] ?? null,
    o4Warning,
  };
}

const FILTERS = [t("stats.allJobs"), "Minijob A", "Minijob B", "Hauptjob"];

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 4, 12, 0, 0));
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Statistik (Seite): Jahresgrenze unabhängig vom Job-Filter", () => {
  it("Jahr: Jahresgrenze 14 % bei Alle / Minijob A / Minijob B / Hauptjob; Jahresverdienst gefiltert", () => {
    setData({});
    render();
    openTab(t("stats.tab.year"));
    const rows = FILTERS.map((f) => {
      clickButton(f);
      return { filter: f, ...readYearKpis() };
    });
    // B3-1/O4 (R2): HB + 2 aktive Minijobs → kein Prozentwert, Warnhinweis bei jedem Filter.
    for (const r of rows) {
      expect(r.limitPct, r.filter).toBeNull();
      expect(r.limitHint, r.filter).toBe(false);
      expect(r.o4Warning, r.filter).toBe(true);
    }
    // Darstellungswerte folgen weiterhin dem Filter.
    expect(rows.map((r) => r.yearEarnings)).toEqual([
      "2.674,00 €",
      "594,00 €",
      "480,00 €",
      "1.600,00 €",
    ]);
  });

  it("ohne Hauptbeschäftigung (2 Minijobs): Jahresgrenze 14 % bei Alle / Minijob A / Minijob B", () => {
    setData({ jobs: [MJ_A, MJ_B], shifts: B4_SHIFTS.filter((s) => s.jobId !== "HB") });
    render();
    openTab(t("stats.tab.year"));
    for (const f of FILTERS.slice(0, 3)) {
      clickButton(f);
      const r = readYearKpis();
      expect(r.limitPct, f).toBe("14"); // 1.020 € / 7.236 €
      expect(r.limitHint, f).toBe(true);
      expect(r.o4Warning, f).toBe(false);
    }
  });

  it("Jahresbericht-Export (PDF/XLSX) bleibt gefiltert; keine Bericht-Tab-UI", () => {
    // Excel ist Premium (einheitliche Exportregel) – für den XLSX-Aufruf Premium aktivieren.
    setData({ settings: { ...B4_SETTINGS, premium: true } });
    render();
    openTab(t("stats.tab.year"));
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((el) =>
      norm(el.textContent ?? "").trim(),
    );
    // S5 / E1: Woche | Monat | Jahr
    expect(tabs).toEqual([t("stats.tab.week"), t("stats.tab.month"), t("stats.tab.year")]);
    expect(tabs).not.toContain(t("stats.tab.report"));
    expect(tabs).not.toContain(t("stats.tab.jobs"));

    const resolve = makeResolver(B4_JOBS, B4_SETTINGS);
    const premiumSettings = { ...B4_SETTINGS, premium: true };
    const cases = [
      [t("stats.allJobs"), "alle"],
      ["Minijob A", "MA"],
      ["Minijob B", "MB"],
      ["Hauptjob", "HB"],
    ] as const;
    for (const [label, jobId] of cases) {
      clickButton(label);
      vi.mocked(exportAnnualPdf).mockClear();
      vi.mocked(exportAnnualXlsx).mockClear();
      clickButton(`${t("stats.export.annualReport")} PDF`);
      clickButton(`${t("stats.export.annualReport")} Excel`);
      const shown = jobId === "alle" ? B4_SHIFTS : B4_SHIFTS.filter((s) => s.jobId === jobId);
      // Der Bericht (inkl. Soll) folgt dem Job-Filter.
      const scope = jobId === "alle" ? B4_JOBS : B4_JOBS.filter((j) => j.id === jobId);
      const base = buildAnnualReport(shown, scope, premiumSettings, 2026, resolve);
      expect(vi.mocked(exportAnnualPdf)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(exportAnnualXlsx)).toHaveBeenCalledTimes(1);
      // Werte bleiben gefiltert; nur das O4-Flag kommt aus den ungefilterten Daten
      // (Job-Filter ändert die Rechtslage nicht), damit der Export keinen % zeigt.
      const expected = {
        ...base,
        multipleMinijobs: true,
        multipleMinijobMonths: withAllJobsO4(base, B4_JOBS, B4_SHIFTS, false).multipleMinijobMonths,
        // DECISIONS R3 Punkt 5: Erklärung nur, wenn der Bericht gefiltert ist.
        multipleMinijobsFromAllJobs: jobId !== "alle",
      };
      expect(expected.multipleMinijobMonths?.length).toBeGreaterThan(0);
      expect(vi.mocked(exportAnnualPdf).mock.calls[0]![0], label).toEqual(expected);
      expect(vi.mocked(exportAnnualXlsx).mock.calls[0]![0], label).toEqual(expected);
      // UI: O4-Warnung statt Prozentwert, unabhängig vom Filter.
      expect(readYearKpis().limitPct, label).toBeNull();
      expect(readYearKpis().o4Warning, label).toBe(true);
    }
    // Gefilterter Export-Prozentsatz wie bisher (z. B. Minijob A ≈ 7 %), nicht der UI-Wert.
    clickButton("Minijob A");
    vi.mocked(exportAnnualPdf).mockClear();
    clickButton(`${t("stats.export.annualReport")} PDF`);
    expect(Math.round(vi.mocked(exportAnnualPdf).mock.calls[0]![0].limitShare)).toBe(7);
  });

  it("ohne geeigneten Minijob (HB/kurzfristig/selbstständig/Altbestand): 0 % wie bisher", () => {
    setData({
      jobs: [HB, KF, SE, LEGACY],
      shifts: [
        ...SHIFTS_HB,
        work("KF", "2026-07-01", "08:00", "16:00"),
        work("SE", "2026-07-02", "08:00", "16:00"),
        work("LG", "2026-07-03", "08:00", "16:00"),
      ],
    });
    render();
    openTab(t("stats.tab.year"));
    for (const f of [t("stats.allJobs"), "Hauptjob", "Altbestand"]) {
      clickButton(f);
      expect(readYearKpis().limitPct, f).toBe("0");
    }
  });
});
