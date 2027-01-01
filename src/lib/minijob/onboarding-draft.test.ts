import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  LEGACY_ONBOARDING_DRAFT_KEYS,
  ONBOARDING_DRAFT_KEY,
  clearOnboardingDraft,
  emptyJobDraft,
  handoffOnboardingDraft,
  isJobDraftReady,
  jobFromDraft,
  loadOnboardingDraft,
  normalizeOnboardingDraft,
  onboardingDraftStorageKey,
  saveOnboardingDraft,
} from "./onboarding-draft";
import { GUEST_SCOPE, userScope } from "./storage-scope";
import { WIZARD_STEP_COUNT, WIZARD_STEP_INDEX } from "./wizard-flow";

const job = { ...emptyJobDraft(15), name: "Café" };
const draft = { step: WIZARD_STEP_INDEX.data, job };

beforeEach(() => window.localStorage.clear());

describe("normalizeOnboardingDraft", () => {
  it("accepts a valid draft", () => {
    expect(normalizeOnboardingDraft(draft)).toEqual(draft);
  });

  it("rejects a bad step or bad job fields", () => {
    for (const step of [WIZARD_STEP_COUNT, -1, 1.5, "1"]) {
      expect(normalizeOnboardingDraft({ step, job })).toBeNull();
    }
    for (const patch of [
      { mode: "nope" },
      { mode: "selbststaendig" },
      { rate: 15 },
      { days: [true] },
      { start: "25:00" },
      { end: "" },
      { breakMinutes: -1 },
    ]) {
      expect(normalizeOnboardingDraft({ step: 1, job: { ...job, ...patch } })).toBeNull();
    }
    expect(normalizeOnboardingDraft(null)).toBeNull();
    expect(normalizeOnboardingDraft("x")).toBeNull();
    expect(normalizeOnboardingDraft({ step: 1, mode: "flex" })).toBeNull();
  });
});

describe("onboarding draft storage", () => {
  it("round-trips across a simulated OAuth remount, stored per scope", () => {
    saveOnboardingDraft(draft);
    expect(window.localStorage.getItem(onboardingDraftStorageKey())).toBeTruthy();
    expect(window.localStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();
    expect(loadOnboardingDraft()).toEqual(draft);
    clearOnboardingDraft();
    expect(loadOnboardingDraft()).toBeNull();
  });

  it("settings and draft survive a reload before the wizard is finished", async () => {
    const store = await import("./store");
    store.updateSettings({ language: "en", bundesland: "BE", onboarded: false });
    saveOnboardingDraft(draft);
    vi.resetModules();
    const storeAfter = await import("./store");
    storeAfter.loadFromStorage();
    expect(storeAfter.getData().settings).toMatchObject({
      language: "en",
      bundesland: "BE",
      onboarded: false,
    });
    expect((await import("./onboarding-draft")).loadOnboardingDraft()).toEqual(draft);
  });

  it("ignores corrupt JSON and drops drafts of the former seven steps", () => {
    window.localStorage.setItem(onboardingDraftStorageKey(), "{not-json");
    expect(loadOnboardingDraft()).toBeNull();
    for (const key of LEGACY_ONBOARDING_DRAFT_KEYS) {
      window.localStorage.setItem(key, JSON.stringify({ step: 5, mode: "flex" }));
      window.localStorage.setItem(`${key}:guest`, JSON.stringify({ step: 5, mode: "flex" }));
    }
    expect(loadOnboardingDraft()).toBeNull();
    for (const key of LEGACY_ONBOARDING_DRAFT_KEYS) {
      expect(window.localStorage.getItem(key)).toBeNull();
      expect(window.localStorage.getItem(`${key}:guest`)).toBeNull();
    }
  });

  it("handoff moves the draft to the account and leaves nothing in the source scope", () => {
    const to = userScope("u1");
    window.localStorage.setItem(onboardingDraftStorageKey(GUEST_SCOPE), JSON.stringify(draft));
    expect(handoffOnboardingDraft(GUEST_SCOPE, to)).toBe(true);
    expect(window.localStorage.getItem(onboardingDraftStorageKey(GUEST_SCOPE))).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(onboardingDraftStorageKey(to))!)).toEqual(draft);
  });

  it("handoff without a job keeps the account's own draft", () => {
    const to = userScope("u1");
    window.localStorage.setItem(onboardingDraftStorageKey(to), JSON.stringify(draft));
    window.localStorage.setItem(
      onboardingDraftStorageKey(GUEST_SCOPE),
      JSON.stringify({ step: 1, job: emptyJobDraft(15) }),
    );
    expect(handoffOnboardingDraft(GUEST_SCOPE, to)).toBe(false);
    expect(JSON.parse(window.localStorage.getItem(onboardingDraftStorageKey(to))!)).toEqual(draft);
  });
});

describe("Job aus dem Entwurf", () => {
  it("Name und Satz über 0 sind Pflicht, Komma ist erlaubt", () => {
    expect(isJobDraftReady(job)).toBe(true);
    expect(isJobDraftReady({ ...job, name: "  " })).toBe(false);
    for (const rate of ["0", "-5", "", "abc"]) expect(isJobDraftReady({ ...job, rate })).toBe(false);
    expect(jobFromDraft({ ...job, rate: "15,50" }, "j", "#000").rate).toBe(15.5);
  });

  it("nur „Fest“ bekommt einen Wochenplan", () => {
    expect(jobFromDraft(job, "j", "#000").week).toBeUndefined();
    const fest = jobFromDraft({ ...job, mode: "fest" }, "j", "#000");
    expect(fest.week).toHaveLength(7);
    expect(fest.weeklyTarget).toBe(37.5);
  });
});
