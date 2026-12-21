import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(here, rel), "utf8");

describe("v1.1 audit fixes", () => {
  it("A: Google sign-in always shows the account chooser", () => {
    expect(read("../lib/minijob/oauth-sign-in.ts")).toMatch(
      /queryParams: \{ prompt: "select_account" \}/,
    );
  });

  it("A: test-data dialog can be cancelled / escaped", () => {
    const src = read("../components/minijob/LocalDataImport.tsx");
    expect(src).toMatch(/action\.cancel/);
    expect(src).toMatch(/e\.key === "Escape"/);
  });

  it("A: wizard after login has skip and sign-out escapes", () => {
    const src = read("../components/minijob/OnboardingWizard.tsx");
    expect(src).toMatch(/skipWizard/);
    expect(src).toMatch(/signOutFromWizard/);
  });

  it("A: wizard wording does not promise account storage before Art. 9 consent", () => {
    const dict = read("../lib/i18n/dict/wizard.ts");
    expect(dict).not.toMatch(/speichert deine Einrichtung am Konto/);
    expect(dict).toMatch(/Art\. 9 DSGVO/);
  });

  it("B: backup controls are disabled until consent is granted", () => {
    const src = read("./einstellungen.tsx");
    expect(src).toMatch(/consentGranted && autoBackup/);
    expect(src).toMatch(/disabled=\{busy \|\| !consentGranted\}/);
    const cloud = read("../lib/minijob/cloud.ts");
    expect(cloud).toMatch(/declineCloudConsent[\s\S]{0,120}autoBackup: false/);
  });

  it("C: mobile layout guards (tables, nav, tabs, FAB)", () => {
    expect(read("./datenschutz.tsx")).not.toMatch(/min-w-\[32rem\]/);
    expect(read("./__root.tsx")).toMatch(/px-2 pb-\[env\(safe-area-inset-bottom\)\]/);
    expect(read("./einstellungen.tsx")).toMatch(/overflow-x-auto/);
    expect(read("./index.tsx")).toMatch(/dash-fab-spacer h-36/);
  });

  it("D: hourly-rate inputs accept cent values like 13.90", () => {
    expect(read("./einstellungen.tsx")).not.toMatch(/step="0\.5"/);
    expect(read("../components/minijob/OnboardingWizard.tsx")).not.toMatch(/step="0\.5"/);
  });

  it("E: empty-account start hides test data in settings section", () => {
    expect(read("../components/minijob/LocalDataImport.tsx")).toMatch(
      /readImportDecision\(getActiveScope\(\), "demo"\)/,
    );
  });
});
