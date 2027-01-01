import { weeklyPlanHours } from "@/lib/minijob/schedule";
import type { FixedDay, Job, WorkMode } from "@/lib/minijob/types";
import { WIZARD_STEP_COUNT } from "@/lib/minijob/wizard-flow";

import { scopedKey, type StorageScope } from "./storage-scope";
import { getActiveScope } from "./store";

/**
 * Überlebt Neuladen und den OAuth-Redirect (gleiche Herkunft).
 * v3: drei Schritte, der Job wird vor der Wahl des Speicherorts eingegeben und reist im
 * Entwurf mit. Entwürfe mit altem Schlüssel (andere Schritte) werden verworfen.
 *
 * Nur Basisname: gespeichert wird je Namensraum (`<base>:u:<id>`, `:demo`, `:guest`), ein
 * Entwurf von Konto A erscheint nie bei Konto B.
 */
export const ONBOARDING_DRAFT_KEY = "minijob-onboarding-draft-v3";
export const LEGACY_ONBOARDING_DRAFT_KEYS = [
  "minijob-onboarding-draft-v1",
  "minijob-onboarding-draft-v2",
] as const;

export function onboardingDraftStorageKey(scope: StorageScope = getActiveScope()): string {
  return scopedKey(ONBOARDING_DRAFT_KEY, scope);
}

export interface OnboardingJobDraft {
  name: string;
  mode: WorkMode;
  /** Eingabetext, damit auch ein noch ungültiger Betrag erhalten bleibt. */
  rate: string;
  /** Montag bis Sonntag. */
  days: boolean[];
  start: string;
  end: string;
  breakMinutes: number;
}

export interface OnboardingDraft {
  /** 0-based wizard step index at the time of save. */
  step: number;
  job: OnboardingJobDraft;
}

export function emptyJobDraft(defaultRate: number): OnboardingJobDraft {
  return {
    name: "",
    mode: "flex",
    rate: String(defaultRate),
    days: [true, true, true, true, true, false, false],
    start: "09:00",
    end: "17:00",
    breakMinutes: 30,
  };
}

export function draftRate(draft: OnboardingJobDraft): number {
  const rate = Number(draft.rate.replace(",", "."));
  return Number.isFinite(rate) && rate > 0 ? rate : 0;
}

export function isJobDraftReady(draft: OnboardingJobDraft): boolean {
  return draft.name.trim().length > 0 && draftRate(draft) > 0;
}

export function draftWeek(draft: OnboardingJobDraft): FixedDay[] {
  return draft.days.map((active) => ({
    active,
    start: draft.start,
    end: draft.end,
    breakMinutes: draft.breakMinutes,
  }));
}

export function jobFromDraft(draft: OnboardingJobDraft, id: string, color: string): Job {
  const job: Job = {
    id,
    name: draft.name.trim(),
    color,
    rate: draftRate(draft),
    mode: draft.mode,
  };
  if (draft.mode === "fest") {
    job.week = draftWeek(draft);
    job.weeklyTarget = weeklyPlanHours(job);
    job.payType = "hourly";
  }
  return job;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Ungültige Entwürfe verwerfen, der Assistent beginnt dann vorn. */
export function normalizeOnboardingDraft(raw: unknown): OnboardingDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const { step, job } = raw as Record<string, unknown>;
  if (typeof step !== "number" || !Number.isInteger(step)) return null;
  if (step < 0 || step >= WIZARD_STEP_COUNT) return null;
  if (!job || typeof job !== "object") return null;
  const j = job as Record<string, unknown>;
  const { name, mode, rate, days, start, end, breakMinutes } = j;
  if (typeof name !== "string" || typeof rate !== "string") return null;
  if (mode !== "flex" && mode !== "fest") return null;
  if (!Array.isArray(days) || days.length !== 7) return null;
  if (typeof start !== "string" || !TIME.test(start)) return null;
  if (typeof end !== "string" || !TIME.test(end)) return null;
  if (typeof breakMinutes !== "number" || !Number.isFinite(breakMinutes) || breakMinutes < 0) {
    return null;
  }
  return {
    step,
    job: { name, mode, rate, days: days.map((d) => d === true), start, end, breakMinutes },
  };
}

export function saveOnboardingDraft(draft: OnboardingDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(onboardingDraftStorageKey(), JSON.stringify(draft));
  } catch {
    /* quota / private mode — OAuth resume may fail; settings still persist */
  }
}

function dropLegacyDrafts(): void {
  for (const key of LEGACY_ONBOARDING_DRAFT_KEYS) {
    window.localStorage.removeItem(key);
    window.localStorage.removeItem(scopedKey(key, getActiveScope()));
  }
}

export function loadOnboardingDraft(): OnboardingDraft | null {
  if (typeof window === "undefined") return null;
  try {
    dropLegacyDrafts();
    const raw = window.localStorage.getItem(onboardingDraftStorageKey());
    if (!raw) return null;
    return normalizeOnboardingDraft(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/**
 * OAuth-Handoff: den Entwurf aus dem Namensraum, in dem Google gestartet wurde, in den
 * Konto-Namensraum verschieben. Die Quelle wird geleert, damit der Jobname nicht bei einer
 * späteren Anmeldung mit einem anderen Konto wieder auftaucht. Ein eigener Entwurf des
 * Kontos bleibt, wenn im mitgebrachten noch kein Job steht.
 */
export function handoffOnboardingDraft(from: StorageScope, to: StorageScope): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(onboardingDraftStorageKey(from));
    if (!raw) return false;
    const draft = normalizeOnboardingDraft(JSON.parse(raw) as unknown);
    if (!draft) return false;
    const target = onboardingDraftStorageKey(to);
    if (window.localStorage.getItem(target) && !isJobDraftReady(draft.job)) return false;
    window.localStorage.setItem(target, JSON.stringify(draft));
    window.localStorage.removeItem(onboardingDraftStorageKey(from));
    return true;
  } catch {
    return false;
  }
}

export function clearOnboardingDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(onboardingDraftStorageKey());
    dropLegacyDrafts();
  } catch {
    /* ignore */
  }
}
