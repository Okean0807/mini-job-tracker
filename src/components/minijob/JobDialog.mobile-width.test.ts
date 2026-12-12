/**
 * Q2/J1 (T-31): JobDialog darf bei 360/390 px nicht breiter als der Bildschirm
 * sein. Layout lässt sich in vitest nicht messen; die Messung (scrollWidth ==
 * clientWidth auf allen vier Tabs) erfolgt per Playwright (siehe Report T-31).
 * Dieser Test sichert die dafür nötigen Layout-Regeln im Quelltext ab.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "JobDialog.tsx"), "utf8");

describe("JobDialog: mobile Breite", () => {
  it("Dialog begrenzt die Grid-Spalte (minmax(0,1fr)) und die Breite auf den Viewport", () => {
    expect(src).toMatch(/<DialogContent className="[^"]*grid-cols-\[minmax\(0,1fr\)\]/);
    expect(src).toMatch(/<DialogContent className="[^"]*max-w-\[calc\(100vw-1rem\)\]/);
  });
  it("Tab-Leiste darf umbrechen, Tabs dürfen schrumpfen", () => {
    expect(src).toMatch(/<TabsList className="[^"]*flex-wrap/);
    const triggers = src.match(/<TabsTrigger [^>]*>/g) ?? [];
    expect(triggers.length).toBe(4);
    for (const tr of triggers) expect(tr).toMatch(/min-w-0/);
  });
  it("jedes native <select> ist auf die Dialogbreite begrenzt", () => {
    const selects = src.match(/<select[\s\S]*?>/g) ?? [];
    expect(selects.length).toBeGreaterThanOrEqual(3);
    for (const s of selects) expect(s).toMatch(/w-full min-w-0 max-w-full/);
  });
});
