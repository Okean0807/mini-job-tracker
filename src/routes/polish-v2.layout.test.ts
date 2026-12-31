import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** Breiten rechnet happy-dom nicht aus; gemessen wurde bei 360 px im Browser. */
describe("Layout bei Großschrift und Handschuh-Modus", () => {
  it("Einstellungen: Tabs brechen um, statt rechts abgeschnitten zu werden", () => {
    const src = read("./einstellungen.tsx");
    expect(src).toMatch(/<TabsList className="[^"]*\bh-auto\b[^"]*\bflex-wrap\b/);
    expect(src).not.toMatch(/<TabsList className="[^"]*overflow-x-auto/);
    const triggers = src.match(/<TabsTrigger [^>]*>/g) ?? [];
    expect(triggers).toHaveLength(4);
    for (const trigger of triggers) expect(trigger).toMatch(/large-half flex-auto/);
    expect(read("../styles.css")).toMatch(/\.large-text \.large-half \{\s*flex-basis: 40%;/);
  });

  it("Hinweise stehen unter dem Seitenkopf, im Handschuh-Modus tiefer", () => {
    expect(read("./__root.tsx")).toContain("var(--toast-top)");
    const css = read("../shell.css");
    const top = (selector: string) =>
      Number(css.split(`${selector} {\n  --toast-top: `)[1]?.split("rem")[0]);
    expect(top(":root")).toBeGreaterThanOrEqual(8.5);
    expect(top('[data-touch="glove"]')).toBeGreaterThan(top(":root"));
  });

  it("Job-Karte: der Satz weicht dem Namen, nicht umgekehrt", () => {
    const src = read("../components/minijob/JobWalletCard.tsx");
    expect(src).toMatch(/flex flex-wrap items-start/);
    expect(src).toMatch(/max-w-\[calc\(100%-3\.5rem\)\] flex-1/);
  });
});
