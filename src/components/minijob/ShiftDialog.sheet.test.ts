import { afterEach, describe, expect, it, vi } from "vitest";

import {
  click,
  DAY,
  has,
  open,
  q,
  save,
  setup,
  setValue,
  teardown,
  work,
} from "./entry-test-harness";
import { tl } from "@/lib/i18n";
import { setFeatureOverridesForTest } from "@/lib/minijob/feature-flags";
import { hasGeoConsent } from "@/lib/minijob/geo-consent";
import { getData } from "@/lib/minijob/store";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
Element.prototype.scrollIntoView = vi.fn();

const JOB = { id: "j1", name: "Reinigung", color: "#0d9488", mode: "flex" as const, rate: 15 };
const label = () => q('[data-testid="entry-save"]').textContent!.replace(/\s+/g, " ").trim();
const kind = (k: string) => click(q(`[data-testid="shift-dialog"] button[data-kind="${k}"]`));

afterEach(teardown);

describe("Eintrag als Bottom Sheet", () => {
  it("Pausen-Chips ändern den Verdienst auf dem Speichern-Knopf sofort", () => {
    setup({ jobs: [JOB] });
    open();
    setValue(q<HTMLInputElement>("#von"), "08:00");
    setValue(q<HTMLInputElement>("#bis"), "12:00");
    click(q('[data-testid="pause-chip-0"]'));
    expect(label()).toBe("Speichern · +60,00 €");
    for (const [minutes, amount] of [
      [15, "56,25"],
      [30, "52,50"],
      [45, "48,75"],
    ] as const) {
      click(q(`[data-testid="pause-chip-${minutes}"]`));
      expect(label()).toBe(`Speichern · +${amount} €`);
    }
    save();
    expect(getData().shifts).toMatchObject([{ start: "08:00", end: "12:00", breakMinutes: 45 }]);
  });

  it("unvollständige oder unmögliche Zeiten: kein Betrag auf dem Knopf", () => {
    setup({ jobs: [JOB] });
    open();
    setValue(q<HTMLInputElement>("#bis"), "");
    expect(label()).toBe("Speichern");
  });

  it("zuletzt genutzte Zeiten setzen Beginn, Ende und Pause", () => {
    setup({
      jobs: [JOB],
      shifts: [work({ id: "a", start: "06:30", end: "10:30", breakMinutes: 0 })],
    });
    open();
    click(q('[data-testid="time-templates"] button'));
    expect(q<HTMLInputElement>("#von").value).toBe("06:30");
    expect(label()).toBe("Speichern · +60,00 €");
    save();
    expect(getData().shifts.find((s) => s.date === DAY)).toMatchObject({
      start: "06:30",
      end: "10:30",
      breakMinutes: 0,
    });
  });

  // Release-Stand: Die gemeinsame Testumgebung schaltet die Schätzung für Altfälle ein.
  it("Krank (D-30): 0,00 €, Hinweis, kein Betrag auf dem Knopf, kein Diagnosefeld", () => {
    setFeatureOverridesForTest({});
    setup({ jobs: [JOB] });
    open();
    kind("krank");
    expect(q('[data-testid="entry-absence-earnings"]').textContent).toMatch(/^0,00\s€$/);
    expect(q('[data-testid="entry-sick-no-estimate"]').textContent).toBe(
      tl("de", "sick.noEstimate"),
    );
    expect(label()).toBe("Speichern");
    expect(q('[data-testid="shift-dialog"]').textContent).not.toMatch(/diagnos/i);
    expect(has("#von")).toBe(false);
  });

  it("Standort erst nach der eigenen Einwilligung (D-31)", () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    setup({ jobs: [JOB] });
    open();
    click(q('[data-testid="entry-more-toggle"]'));
    click(q('[data-testid="worklog-geo-controls"] button'));
    expect(has('[data-testid="geo-consent-dialog"]')).toBe(true);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    click(q('[data-testid="geo-consent-deny"]'));
    expect(hasGeoConsent()).toBe(false);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
