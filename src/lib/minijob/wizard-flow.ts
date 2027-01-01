/**
 * Einrichtungsassistent ab v2.1.0: drei Schritte (Sprache → Job → Speicherort).
 * Der Index steht im Entwurf (`onboarding-draft.ts`); eine neue Reihenfolge braucht dort
 * einen neuen Schlüssel.
 */

import type { Job, Settings } from "./types";

export const WIZARD_STEPS = ["language", "job", "data"] as const;

export type WizardStepKey = (typeof WIZARD_STEPS)[number];

export const WIZARD_STEP_COUNT = WIZARD_STEPS.length;

export const WIZARD_STEP_INDEX = {
  language: 0,
  job: 1,
  data: 2,
} as const;

/** Auth statuses the wizard uses (matches useAuthSession). */
export type WizardAuthStatus = "loading" | "signed_in" | "signed_out";

/** Minimal settings slice used by the completion gate. */
export type WizardGateSettings = Pick<Settings, "onboarded" | "wizardCompletedAt">;

/**
 * True only when onboarding truly finished:
 * onboarded===true AND (at least one job OR finish() stamped wizardCompletedAt).
 * Skip-era / incomplete profiles with onboarded:true but no jobs and no stamp
 * are NOT complete — wizard must still show.
 */
export function isWizardComplete(
  settings: WizardGateSettings | null | undefined,
  jobs: readonly Job[] | readonly unknown[] | null | undefined,
): boolean {
  if (settings?.onboarded !== true) return false;
  const hasJobs = Array.isArray(jobs) && jobs.length > 0;
  const stamp = settings.wizardCompletedAt;
  const hasStamp = typeof stamp === "number" && Number.isFinite(stamp) && stamp > 0;
  return hasJobs || hasStamp;
}

/**
 * Gate for __root: wizard only while onboarding is incomplete.
 * Cloud restore of a completed profile (isWizardComplete) → hide wizard.
 * Empty/partial / Skip-era backups stay incomplete → keep wizard.
 */
export function shouldShowOnboardingWizard(
  settings: WizardGateSettings | null | undefined,
  jobs: readonly Job[] | readonly unknown[] | null | undefined = [],
): boolean {
  return !isWizardComplete(settings, jobs);
}

/**
 * Darf „Fertig“ im Schritt „Speicherort“ erscheinen? Nur mit getroffener Wahl:
 * bestätigte Google-Sitzung oder Lokalmodus.
 */
export function canFinishWizard(authStatus: WizardAuthStatus, localMode: boolean): boolean {
  return localMode || authStatus === "signed_in";
}

/** Fortsetzen nach Neuladen/OAuth: ohne gültigen Job geht es nie direkt zum Speicherort. */
export function resolveWizardResumeStep(
  draftStep: number | null | undefined,
  jobReady: boolean,
): number {
  const step =
    typeof draftStep === "number" && Number.isInteger(draftStep) && draftStep >= 0
      ? Math.min(draftStep, WIZARD_STEP_COUNT - 1)
      : WIZARD_STEP_INDEX.language;
  return step === WIZARD_STEP_INDEX.data && !jobReady ? WIZARD_STEP_INDEX.job : step;
}
