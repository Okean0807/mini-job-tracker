/**
 * D2 (T-31): Verdienst-Kachel summiert alle Monatseinträge (inkl. geplanter),
 * die Minijob-Grenze zählt nur Einträge bis heute. Der erklärende Hinweis
 * erscheint nur, wenn es geplante (zukünftige) Einträge gibt.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { tl } from "@/lib/i18n";
import type { LimitUsage } from "@/lib/minijob/limits";

vi.mock("@/lib/i18n", async (orig) => {
  const actual = await orig<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useT: () => ({
      lang: "de",
      locale: "de-DE",
      t: (k: string, v?: Record<string, string | number>) => actual.tl("de", k, v),
    }),
  };
});

import { LimitCard } from "./LimitCard";
import { hasPlannedEntries } from "./planned-entries";

const usage = {
  earnings: 407.08,
  earningsLimit: 603,
  earningsShare: 67.5,
  earningsLeft: 195.92,
  hours: 30,
  hoursLimit: 50,
  hoursShare: 60,
  hoursLeft: 20,
  share: 67.5,
} as unknown as LimitUsage;

const card = (note: boolean) =>
  renderToStaticMarkup(
    createElement(LimitCard, {
      usage,
      scopeLabel: "Monat",
      rate: 12.82,
      auto: true,
      actualOnlyNote: note,
    }),
  );

describe("D2: Hinweis zu geplanten Einträgen", () => {
  it("hasPlannedEntries: nur Einträge nach dem Stichtag zählen", () => {
    expect(hasPlannedEntries([{ date: "2026-12-03" }], "2026-12-03")).toBe(false);
    expect(hasPlannedEntries([{ date: "2026-12-02" }], "2026-12-03")).toBe(false);
    expect(hasPlannedEntries([{ date: "2026-12-02" }, { date: "2026-12-04" }], "2026-12-03")).toBe(
      true,
    );
    expect(hasPlannedEntries([], "2026-12-03")).toBe(false);
  });
  it("LimitCard: Hinweis mit geplantem Eintrag sichtbar, ohne nicht", () => {
    expect(card(true)).toContain('data-testid="limit-actual-only"');
    expect(card(true)).toContain(tl("de", "limit.actualOnly"));
    expect(card(false)).not.toContain("limit-actual-only");
  });
  it("Schlüssel in allen 5 Sprachen vorhanden und nicht leer", () => {
    for (const lang of ["de", "en", "ru", "tr", "pl"] as const) {
      for (const k of ["dash.includesPlanned", "limit.actualOnly"]) {
        expect(tl(lang, k)).not.toBe(k);
        expect(tl(lang, k).length).toBeGreaterThan(5);
      }
    }
  });
});
