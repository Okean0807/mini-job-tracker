/**
 * Q6 (T-31): axe-Befunde critical/serious aus dem UI-Audit (Anhang A).
 * axe selbst läuft per Playwright (Report T-31); dieser Test hält die
 * Korrekturen im Quelltext fest, damit sie nicht unbemerkt zurückfallen.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dir = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(dir, rel), "utf8");

describe("a11y T-31", () => {
  it("jobs: keine verschachtelten interaktiven Elemente (kein span role=button in der Karte)", () => {
    const src = read("jobs.tsx");
    expect(src).not.toMatch(/<span[^>]*role="button"/);
    const card = read("../components/minijob/JobWalletCard.tsx");
    expect(card).not.toMatch(/role="button"/);
    expect(card).toMatch(/\{t\("job\.makeDefault"\)\}\s*<\/button>/);
  });
  it("statistik: Tabs ohne TabsContent verweisen nicht per aria-controls ins Leere", () => {
    const src = read("statistik.tsx");
    const triggers = src.match(/<TabsTrigger value="(woche|monat|jahr)"[^>]*>/g) ?? [];
    expect(triggers).toHaveLength(3);
    for (const tr of triggers) expect(tr).toContain("aria-controls={undefined}");
  });
  it("dokumente: jeder SelectTrigger hat einen Namen", () => {
    const src = read("dokumente.tsx");
    const triggers = src.match(/<SelectTrigger[^>]*>/g) ?? [];
    expect(triggers.length).toBeGreaterThanOrEqual(4);
    for (const tr of triggers) expect(tr).toMatch(/aria-label=/);
  });
  it("einstellungen: scrollbare Feiertagsliste ist per Tastatur fokussierbar", () => {
    expect(read("einstellungen.tsx")).toMatch(/<ul\s+tabIndex=\{0\}\s+className="max-h-40/);
  });
  it("GoalsCard: Fortschrittsbalken hat einen Namen, Button-Name = sichtbarer Text", () => {
    const src = read("../components/minijob/GoalsCard.tsx");
    expect(src).toMatch(/<Progress\s+aria-label=\{g\.goal\.name\}/);
    expect(src).not.toMatch(/aria-label=\{g\.goal\.name\}\s*>/);
  });
});
