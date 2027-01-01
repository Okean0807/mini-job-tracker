import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("v2.1.0: entfernte Bereiche in „Mehr“", () => {
  it("kein PIN/Passkey, kein Standort, keine Stilwahl, kein Modus „Einfach“", () => {
    const src = read("einstellungen.tsx");
    expect(src).not.toMatch(/\bpin\b|biometric|geoConsent|designStyle|uiMode/i);
    expect(read("__root.tsx")).not.toMatch(/PinLock|unlocked|uiMode/);
  });

  it("geblieben: hell/dunkel, Sprache, Großschrift, Handschuh-Modus", () => {
    const src = read("einstellungen.tsx");
    for (const key of ["themeMode", "LANGUAGES", "largeText", "touchSize"]) {
      expect(src).toContain(key);
    }
  });
});

describe("Eintrag: Bedienleiste", () => {
  it("beachtet die Safe Area", () => {
    expect(read("../components/minijob/ShiftDialog.tsx")).toMatch(/safe-area-inset-bottom/);
  });
});
