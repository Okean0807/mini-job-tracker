import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({ success: vi.fn(), message: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ children }: { children?: unknown }) => children,
}));

import { tl } from "@/lib/i18n";
import { formatEuro, isoDate, monthNames } from "@/lib/minijob/calc";
import { monthUsage } from "@/lib/minijob/limits";
import { makeResolver } from "@/lib/minijob/resolve";
import { getData, replaceAll } from "@/lib/minijob/store";
import type { Lang, Shift } from "@/lib/minijob/types";
import { whatIfBasis } from "@/lib/minijob/what-if";
import { Route as IndexRoute } from "@/routes/index";
import { Route as JobsRoute } from "@/routes/jobs";

import { LimitCard } from "./LimitCard";
import { RepeatShiftTile } from "./RepeatShiftTile";
import { TimeAccountCard } from "./TimeAccountCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Page = { options: { component: ComponentType } };
const Overview = (IndexRoute as unknown as Page).options.component;
const JobsPage = (JobsRoute as unknown as Page).options.component;

const TODAY = "2026-09-24";
const work = (id: string, date: string, extra: Partial<Shift> = {}): Shift => ({
  id,
  kind: "arbeit",
  date,
  start: "08:00",
  end: "12:30",
  breakMinutes: 30,
  jobId: "J",
  ...extra,
});

let container: HTMLDivElement;
let root: Root;
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = (el: HTMLElement | null) => act(() => el!.click());
const render = (type: ComponentType) => act(() => root.render(createElement(type)));

function seed(shifts: Shift[], extra: Record<string, unknown> = {}, language: Lang = "de") {
  act(() =>
    replaceAll({
      shifts,
      jobs: [
        { id: "J", name: "Café", color: "#0d9488", mode: "flex", rate: 15 },
        { id: "A", name: "Kiosk", color: "#aa3300", mode: "flex", rate: 13, archived: true },
      ],
      settings: { language, activeJobId: "J", onboarded: true },
      ...extra,
    } as never),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00`));
  Element.prototype.scrollIntoView = vi.fn();
  vi.clearAllMocks();
  seed([]);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  localStorage.clear();
});

describe("„Was wäre wenn?“ auf dem Zifferblatt", () => {
  function Card() {
    const { shifts, jobs, settings } = getData();
    return createElement(LimitCard, {
      usage: monthUsage(shifts, makeResolver(jobs, settings), settings, 2026, 8),
      scopeLabel: "Monat",
      rate: 15,
      auto: true,
      hero: "plain",
      whatIfBasis: whatIfBasis({ jobs, settings }),
    });
  }

  it("zeigt Prognose und sanfte Warnung, zweiter Tipp setzt zurück, der Speicher bleibt gleich", () => {
    // 9 Schichten zu 4 h × 15 € = 540 €
    seed(Array.from({ length: 9 }, (_, i) => work(`w${i}`, `2026-09-0${i + 1}`)));
    const before = JSON.stringify(getData());
    const stored = JSON.stringify({ ...localStorage });
    render(Card);
    expect(q("limit-dial-preview")).toBeNull();

    click(q("what-if-4"));
    expect(norm(q("what-if-result")!.textContent)).toContain(norm(formatEuro(600)));
    expect(q("what-if-result")!.querySelector("[data-exceeded=false]")).not.toBeNull();
    expect(q("limit-dial-preview")!.dataset["level"]).toBe("near");

    click(q("what-if-6"));
    const warning = q("what-if-result")!.querySelector("[data-exceeded=true]");
    expect(norm(warning!.textContent)).toBe(
      norm(tl("de", "whatif.over", { amount: formatEuro(27), limit: formatEuro(603) })),
    );
    expect(q("limit-dial-preview")!.dataset["level"]).toBe("over");
    // Der echte Stand der Anzeige bleibt der echte Stand.
    expect(document.querySelector("[role=progressbar]")!.getAttribute("aria-valuenow")).toBe("90");

    click(q("what-if-6"));
    expect(q("what-if-result")).toBeNull();
    expect(JSON.stringify(getData())).toBe(before);
    expect(JSON.stringify({ ...localStorage })).toBe(stored);
  });
});

describe("Letzte Schicht wiederholen", () => {
  it("erfasst die letzte Schicht für heute; „Rückgängig“ entfernt genau diesen Eintrag", () => {
    seed([
      work("old", "2026-09-20", { start: "06:00", end: "07:00" }),
      work("last", "2026-09-22", { note: "privat", workCode: "UR" }),
      work("planned", "2026-09-29"),
      work("sick", "2026-09-23", { kind: "krank" }),
    ]);
    render(RepeatShiftTile);
    expect(norm(q("repeat-shift")!.textContent)).toContain("Café");
    expect(norm(q("repeat-shift")!.textContent)).toContain(norm(formatEuro(60)));

    click(q("repeat-shift"));
    const added = getData().shifts.filter((s) => s.date === TODAY);
    expect(added).toMatchObject([
      { kind: "arbeit", start: "08:00", end: "12:30", breakMinutes: 30, jobId: "J", rate: 15 },
    ]);
    expect(added[0]).toMatchObject({ workCode: "UR" });
    expect(added[0]!.note).toBeUndefined();

    // Kein zweiter Eintrag durch Doppeltippen.
    expect(q("repeat-shift")!.hasAttribute("disabled")).toBe(true);
    const [text, options] = toast.success.mock.calls[0]!;
    expect(text).toBe(tl("de", "repeat.saved"));
    expect(options.action.label).toBe("Rückgängig");
    act(() => options.action.onClick());
    expect(
      getData()
        .shifts.map((s) => s.id)
        .sort(),
    ).toEqual(["last", "old", "planned", "sick"]);
    expect(q("repeat-shift")!.hasAttribute("disabled")).toBe(false);
  });

  it("ohne Arbeitsschicht oder nur aus archiviertem Job: keine Kachel", () => {
    seed([work("a", "2026-09-10", { jobId: "A" }), work("p", "2026-09-30")]);
    render(RepeatShiftTile);
    expect(q("repeat-shift")).toBeNull();
  });
});

describe("Übersicht", () => {
  const day = (n: number) =>
    [...container.querySelectorAll<HTMLElement>("button.aspect-square")].find(
      (b) => b.querySelector("span > span")?.textContent === String(n),
    )!;

  it("Tipp auf einen Tag filtert die Liste, ein weiterer Tipp zeigt wieder den Monat", () => {
    seed([
      work("a", "2026-09-02"),
      work("b", "2026-09-03"),
      work("c", "2026-09-03", { kind: "urlaub" }),
    ]);
    render(Overview);
    const rows = () => q("month-entries")!.querySelectorAll("li").length;
    expect(rows()).toBe(3);
    click(day(2));
    expect(rows()).toBe(1);
    expect(day(2).getAttribute("aria-pressed")).toBe("true");
    expect(q("day-edit")!.textContent).toContain(tl("de", "day.add"));
    expect(document.querySelector("[role=dialog]")).toBeNull();
    click(day(2));
    expect(rows()).toBe(3);
    click(day(3));
    expect(rows()).toBe(2);
    click(q("day-filter-clear"));
    expect(rows()).toBe(3);
  });

  it("leerer Tag öffnet weiterhin direkt den neuen Eintrag", () => {
    seed([work("a", "2026-09-02")]);
    render(Overview);
    click(day(15));
    expect(document.querySelector("[role=dialog]")!.textContent).toContain(
      tl("de", "shift.newTitle"),
    );
  });

  it("nur Abwesenheit: der Zeitraum bleibt über den Tag bearbeitbar", () => {
    seed([work("u", "2026-09-08", { kind: "urlaub" })]);
    render(Overview);
    click(day(8));
    expect(q("day-edit")!.textContent).toContain(tl("de", "day.editAbsence"));
    click(q("day-edit"));
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    expect(q("shift-dialog")).toBeNull();
  });
});

describe("Jobs und Zeitkonto in allen Sprachen", () => {
  const LANGS: Lang[] = ["de", "en", "ru", "tr", "pl"];

  it.each(LANGS)("%s: Karte mit Satz, Stunden, Verdienst und Status", (lang) => {
    seed([work("a", "2026-09-02"), work("b", "2026-08-30")], {}, lang);
    render(JobsPage);
    const cards = [...document.querySelectorAll<HTMLElement>("[data-testid=job-card]")];
    expect(cards.map((c) => c.getAttribute("aria-label"))).toEqual(["Café", "Kiosk"]);
    const text = norm(cards[0]!.textContent);
    for (const part of [
      formatEuro(15),
      formatEuro(60),
      tl(lang, "job.statusActive"),
      tl(lang, "job.hoursIn", { month: monthNames()[8]! }),
      tl(lang, "job.default"),
    ])
      expect(text).toContain(norm(part));
    expect(norm(cards[1]!.textContent)).toContain(tl(lang, "job.statusArchived"));
    expect(cards[0]!.querySelector("svg[data-sprite]")).not.toBeNull();
    click(cards[0]!.querySelector<HTMLElement>("[data-testid=job-edit]"));
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
  });

  it.each(["ru", "tr", "pl"] as Lang[])("%s: Zeitkonto ohne englische Texte", (lang) => {
    seed([], {}, lang);
    render(() =>
      createElement(TimeAccountCard, {
        account: { soll: 40, ist: 30, saldo: -10, vacationDays: 1, sickDays: 2 } as never,
        monthLabel: "",
        year: 2026,
      }),
    );
    for (const key of ["title", "saldo", "soll", "ist", "vacation", "sick"]) {
      const value = tl(lang, `timeAccount.${key}`);
      expect(value).not.toBe(tl("en", `timeAccount.${key}`));
      expect(norm(container.textContent)).toContain(value);
    }
  });
});

it("heute = Testdatum", () => expect(isoDate(new Date())).toBe(TODAY));
