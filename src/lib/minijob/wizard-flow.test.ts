import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { SELECTABLE_WORK_MODES } from "./types";
import {
  WIZARD_STEPS,
  WIZARD_STEP_COUNT,
  WIZARD_STEP_INDEX,
  canFinishWizard,
  isWizardComplete,
  resolveWizardResumeStep,
  shouldShowOnboardingWizard,
} from "./wizard-flow";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("drei Schritte (v2.1.0)", () => {
  it("Sprache → Job → Speicherort", () => {
    expect(WIZARD_STEPS).toEqual(["language", "job", "data"]);
    expect(WIZARD_STEP_COUNT).toBe(3);
    expect(WIZARD_STEP_INDEX).toEqual({ language: 0, job: 1, data: 2 });
  });

  it("Fortsetzen: ohne gültigen Job nie direkt beim Speicherort", () => {
    expect(resolveWizardResumeStep(undefined, false)).toBe(WIZARD_STEP_INDEX.language);
    expect(resolveWizardResumeStep(-1, true)).toBe(WIZARD_STEP_INDEX.language);
    expect(resolveWizardResumeStep(WIZARD_STEP_INDEX.job, false)).toBe(WIZARD_STEP_INDEX.job);
    expect(resolveWizardResumeStep(WIZARD_STEP_INDEX.data, false)).toBe(WIZARD_STEP_INDEX.job);
    expect(resolveWizardResumeStep(WIZARD_STEP_INDEX.data, true)).toBe(WIZARD_STEP_INDEX.data);
    expect(resolveWizardResumeStep(99, true)).toBe(WIZARD_STEP_INDEX.data);
  });

  it("Fertig nur mit Lokalmodus oder bestätigter Google-Sitzung", () => {
    expect(canFinishWizard("signed_out", true)).toBe(true);
    expect(canFinishWizard("loading", true)).toBe(true);
    expect(canFinishWizard("signed_in", false)).toBe(true);
    expect(canFinishWizard("signed_out", false)).toBe(false);
    expect(canFinishWizard("loading", false)).toBe(false);
  });

  it("Fußleiste klebt unten und beachtet die Safe Area", () => {
    const src = readFileSync(join(root, "components/minijob/OnboardingWizard.tsx"), "utf8");
    expect(src).toMatch(/safe-area-inset-bottom/);
    expect(src).toMatch(/min-h-11/);
    expect(src).toMatch(/sticky bottom-0/);
  });
});

describe("returning user skips wizard", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.resetModules();
  });

  it("root gates wizard via shouldShowOnboardingWizard(settings, jobs)", () => {
    const rootSrc = readFileSync(join(root, "routes/__root.tsx"), "utf8");
    expect(rootSrc).toMatch(/shouldShowOnboardingWizard\(loaded, data\.jobs\)/);
    expect(rootSrc).toMatch(/shouldShowOnboardingWizard\(settings, jobs\)/);
    expect(rootSrc).toMatch(/ready && showWizard \?/);
  });

  it("completed users with jobs do not need the wizard", async () => {
    const store = await import("./store");
    store.updateSettings({ onboarded: true, wizardCompletedAt: Date.now(), language: "de" });
    const data = store.getData();
    expect(isWizardComplete(data.settings, data.jobs)).toBe(true);
    expect(shouldShowOnboardingWizard(data.settings, data.jobs)).toBe(false);
  });
});

describe("wizard gate", () => {
  it("completed onboarded users skip wizard (Dashboard)", () => {
    expect(shouldShowOnboardingWizard({ onboarded: true, wizardCompletedAt: 1 }, [])).toBe(false);
    expect(shouldShowOnboardingWizard({ onboarded: true }, [{ id: "j1" }])).toBe(false);
  });

  it("empty/partial backup onboarded flag must not look completed", () => {
    expect(shouldShowOnboardingWizard({ onboarded: false }, [])).toBe(true);
    expect(shouldShowOnboardingWizard(undefined, [])).toBe(true);
    expect(shouldShowOnboardingWizard(null, [])).toBe(true);
  });

  it("Skip-era onboarded:true without jobs/stamp cannot hide wizard", () => {
    expect(isWizardComplete({ onboarded: true }, [])).toBe(false);
    expect(shouldShowOnboardingWizard({ onboarded: true }, [])).toBe(true);
  });

  it("isWizardComplete requires onboarded + (jobs OR wizardCompletedAt)", () => {
    expect(isWizardComplete({ onboarded: false }, [{ id: "j" }])).toBe(false);
    expect(isWizardComplete({ onboarded: true }, [])).toBe(false);
    expect(isWizardComplete({ onboarded: true, wizardCompletedAt: 0 }, [])).toBe(false);
    expect(isWizardComplete({ onboarded: true, wizardCompletedAt: 42 }, [])).toBe(true);
    expect(isWizardComplete({ onboarded: true }, [{ id: "j" }])).toBe(true);
  });

  it("finish() stamps wizardCompletedAt in OnboardingWizard", () => {
    const src = readFileSync(join(root, "components/minijob/OnboardingWizard.tsx"), "utf8");
    expect(src).toMatch(/wizardCompletedAt:\s*Date\.now\(\)/);
    expect(src).toMatch(/onboarded:\s*true/);
  });

  it("applyRemote uses isWizardComplete (incomplete stays wizard)", () => {
    const cloudSrc = readFileSync(join(root, "lib/minijob/cloud.ts"), "utf8");
    expect(cloudSrc).toMatch(/isWizardComplete\(merged\.settings, merged\.jobs\)/);
    expect(cloudSrc).toMatch(/onboarded: false/);
    expect(cloudSrc).toMatch(/KEEP jobs\/shifts/);
  });

  it("finish() completes wizard in demo (onboarded + stamp; localDemoMode kept)", async () => {
    window.localStorage.clear();
    vi.resetModules();
    const store = await import("./store");
    store.updateSettings({
      localDemoMode: true,
      onboarded: true,
      wizardCompletedAt: Date.now(),
      language: "de",
    });
    const data = store.getData();
    expect(data.settings.localDemoMode).toBe(true);
    expect(isWizardComplete(data.settings, data.jobs)).toBe(true);
    expect(shouldShowOnboardingWizard(data.settings, data.jobs)).toBe(false);
  });

});

describe("v2.0.2: „Selbstständig“ gibt es im Assistenten nicht mehr", () => {
  it("Assistent bietet nur Flex und Fest an und kennt keinen Sonderweg", () => {
    expect(SELECTABLE_WORK_MODES).toEqual(["flex", "fest"]);
    const src = readFileSync(join(root, "components/minijob/OnboardingWizard.tsx"), "utf8");
    expect(src).toMatch(/SELECTABLE_WORK_MODES\.map/);
    expect(src).not.toMatch(/selbststaendig|\.self\./);
  });

  it("i18n: keine Texte zur Selbstständigkeit und keine veraltete Grenze 556", () => {
    for (const file of ["wizard", "v210"]) {
      const dict = readFileSync(join(root, `lib/i18n/dict/${file}.ts`), "utf8");
      expect(dict).not.toMatch(/selbst(st)?ändig|self-employed|самозан|serbest|samozatr|556/i);
    }
  });
});
