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
    const shell = read("../shell.css");
    expect(shell).toMatch(/bottom: calc\(0\.75rem \+ env\(safe-area-inset-bottom\)\)/);
    expect(shell).toMatch(/padding: calc\(0\.5rem \+ env\(safe-area-inset-top\)\)/);
    expect(read("./einstellungen.tsx")).toMatch(/<TabsList className="[^"]*\bflex-wrap\b/);
    expect(shell).toMatch(/padding-bottom: calc\(var\(--dock-clear\) \+ var\(--dock-gap\)\)/);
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

  it("C2: recipient table is wide, unbroken and unfaded at scroll end", () => {
    const src = read("./datenschutz.tsx");
    expect(src).not.toMatch(/mask-image/);
    expect(src).toMatch(/min-w-\[46rem\][^"]*\[overflow-wrap:normal\]/);
    expect(src).toMatch(/min-w-\[9rem\]/);
  });

  it("A2: wizard storage step logged out has a close (X) escape", () => {
    const src = read("../components/minijob/OnboardingWizard.tsx");
    expect(src).toMatch(/WIZARD_STEP_INDEX\.data && authStatus === "signed_out"/);
    expect(src).toMatch(/aria-label=\{t\("action\.close"\)\}/);
  });

  it("B2: disabled backup button is visually muted, not primary", () => {
    const src = read("./einstellungen.tsx");
    expect(src).toMatch(/bg-muted text-muted-foreground shadow-none/);
  });

  it("F: account deletion uses in-app AlertDialog, not window.confirm", () => {
    const src = read("./einstellungen.tsx");
    expect(src).toMatch(/AlertDialog/);
    expect(src).toMatch(/account-delete-confirm/);
    expect(src).not.toMatch(/window\.confirm\(t\("set\.account\.delete\.confirm"\)\)/);
  });

  it("G: locked vault shows unlock hint, no dead retry; first-sync conflict surfaced", () => {
    expect(read("./einstellungen.tsx")).toMatch(/sync\.status === "locked"/);
    const controls = read("../components/minijob/CloudVaultControls.tsx");
    expect(controls).not.toMatch(/backupNow\(\)\.catch\(\(\) => undefined\)/);
    expect(controls).toMatch(/toast\.error\(t\(vaultErrorKey\(err\)\)\)/);
    expect(read("../lib/minijob/vault-state.ts")).toMatch(/CasStaleError: ".*conflictFirstSync"/);
  });

  it("H: settings section offers explicit empty-account start for test data", () => {
    const src = read("../components/minijob/LocalDataImport.tsx");
    expect(src).toMatch(/demo-empty-account-btn/);
    expect(src).toMatch(/declineImport\("demo"\)/);
    // Regression: button must not be candidate/decision-gated. A signed-in
    // account always sees the demo block (even with no candidate or an
    // already-recorded decision); only the import offer is decision-gated.
    expect(src).toMatch(/const showDemoBlock = signedIn && inAccount;/);
    expect(src).toMatch(/if \(!legacy && !discardable && !showDemoBlock\) return null;/);
    expect(src).not.toMatch(/if \(!legacy && !demo && !discardable\) return null;/);
    expect(src).toMatch(/demo && demoDecision === null/);
  });

  it("I: recovery key look-alikes normalized and copy button present", () => {
    const env = read("../lib/minijob/crypto/envelope.ts");
    expect(env).toMatch(/replace\(\/0\/g, "O"\)/);
    expect(env).toMatch(/replace\(\/1\/g, "I"\)/);
    expect(env).toMatch(/replace\(\/8\/g, "B"\)/);
    expect(read("../components/minijob/CloudVaultControls.tsx")).toMatch(/vault-recovery-copy/);
    expect(read("../lib/i18n/dict/cloud-e2e.ts")).toMatch(/cloud\.vault\.recoveryCopy/);
  });
});
