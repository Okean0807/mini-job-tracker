/**
 * D-23: Premium ist entfernt – Excel (Monat, Jahresübersicht) und PDF laufen immer,
 * unabhängig vom veralteten Flag `settings.premium`. Geprüft am echten Aufrufort (StatsPage).
 */
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ data: null as unknown }));
const toastMock = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ children }: { children?: unknown }) => children,
}));
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/lib/minijob/annual-export", () => ({
  exportAnnualPdf: vi.fn(),
  exportAnnualXlsx: vi.fn(),
}));
vi.mock("@/lib/minijob/export", async (importOriginal) => {
  // sickExportFields (G5) bleibt echt: Statistik baut damit den Export-Kontext.
  const actual = await importOriginal<typeof import("@/lib/minijob/export")>();
  return { ...actual, exportXlsx: vi.fn() };
});
vi.mock("@/lib/minijob/arbeitsnachweis", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minijob/arbeitsnachweis")>();
  return { ...actual, exportArbeitsnachweisPdf: vi.fn() };
});
vi.mock("@/lib/minijob/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minijob/store")>();
  return { ...actual, useAppData: () => state.data };
});

import { tl } from "@/lib/i18n";
import { exportAnnualPdf, exportAnnualXlsx } from "@/lib/minijob/annual-export";
import { exportArbeitsnachweisPdf } from "@/lib/minijob/arbeitsnachweis";
import { exportXlsx } from "@/lib/minijob/export";
import { B4_JOBS, B4_SETTINGS, work } from "@/lib/minijob/__fixtures__/stats-legal-limit";
import { Route } from "./statistik";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const StatsPage = (Route as unknown as { options: { component: ComponentType } }).options.component;
const t = (key: string) => tl("de", key);
const norm = (s: string) => s.replace(/\u00a0/g, " ");

let container: HTMLDivElement;
let root: Root;

function render(premium: boolean) {
  state.data = {
    shifts: [
      work("MA", "2026-10-02", "08:00", "12:00"),
      work("MA", "2026-10-05", "08:00", "12:00"),
    ],
    jobs: B4_JOBS,
    payments: [],
    objects: [],
    settings: { ...B4_SETTINGS, premium },
  };
  act(() => {
    root.render(createElement(StatsPage));
  });
}

function click(label: string) {
  const btn = [...container.querySelectorAll("button")].find(
    (b) => norm(b.textContent ?? "").trim() === label,
  );
  if (!btn) throw new Error(`Button ${label} fehlt`);
  act(() => {
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function openYear() {
  const tab = [...container.querySelectorAll('[role="tab"]')].find(
    (b) => norm(b.textContent ?? "").trim() === t("stats.tab.year"),
  ) as HTMLElement;
  act(() => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    tab.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
  });
}

const MONTH_XLSX = t("exports.excel");
const MONTH_PDF = t("exports.pdf");
const ANNUAL_XLSX = t("exports.annualExcel");
const ANNUAL_PDF = t("exports.annualPdf");

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 4, 12, 0, 0));
});
afterAll(() => vi.useRealTimers());
beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Export ist immer frei (auch bei settings.premium=false)", () => {
  it("Monat: genau ein Excel und ein PDF (Arbeitsnachweis), kein Hinweis", () => {
    render(false);
    click(MONTH_XLSX);
    expect(exportXlsx).toHaveBeenCalledTimes(1);
    click(MONTH_PDF);
    expect(exportArbeitsnachweisPdf).toHaveBeenCalledTimes(1);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("Jahr: Jahresübersicht als Excel und PDF", () => {
    render(false);
    openYear();
    click(ANNUAL_XLSX);
    click(ANNUAL_PDF);
    expect(exportAnnualXlsx).toHaveBeenCalledTimes(1);
    expect(exportAnnualPdf).toHaveBeenCalledTimes(1);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("veraltetes Flag premium=true ändert nichts", () => {
    render(true);
    click(MONTH_XLSX);
    expect(exportXlsx).toHaveBeenCalledTimes(1);
    expect(toastMock.error).not.toHaveBeenCalled();
  });
});

describe("Statistik zeigt die vier Stundenkennzahlen getrennt", () => {
  it("Monat und Jahr: Beschriftungen und Werte (2 × 4 h gearbeitet, keine Abwesenheit)", () => {
    render(false);
    const monthText = norm(container.textContent ?? "");
    for (const key of ["hours.worked", "hours.paidAbsence", "hours.paidTotal", "hours.soll"]) {
      expect(monthText, key).toContain(t(key));
    }
    expect(monthText).toMatch(new RegExp(`${t("hours.worked")}\\s*8,00 h`.replace(".", "\\.")));
    expect(monthText).toMatch(new RegExp(`${t("hours.paidAbsence")}\\s*0,00 h`));
    expect(monthText).toMatch(new RegExp(`${t("hours.paidTotal")}\\s*8,00 h`));
    openYear();
    expect(norm(container.textContent ?? "")).toContain(t("hours.paidTotal"));
  });
});
