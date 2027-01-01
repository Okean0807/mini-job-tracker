/** v2.1.0: Einrichtung in drei Schritten, geprüft mit ECHTEM Store und gemockter Anmeldung. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  value: { status: "signed_out", session: null } as {
    status: string;
    session: { user: { email: string } } | null;
  },
  signIn: vi.fn(async () => ({ error: null })),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: unknown }) => children,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-auth-session", () => ({ useAuthSession: () => auth.value }));
vi.mock("@/lib/minijob/oauth-sign-in", () => ({ signInWithOAuthProvider: auth.signIn }));

import { tl } from "@/lib/i18n";
import { setFeatureOverridesForTest } from "@/lib/minijob/feature-flags";
import {
  emptyJobDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
} from "@/lib/minijob/onboarding-draft";
import { getActiveScope, getData, useAppData } from "@/lib/minijob/store";
import { WIZARD_STEP_INDEX, shouldShowOnboardingWizard } from "@/lib/minijob/wizard-flow";

import { click, has, q, setValue, setup, teardown } from "./entry-test-harness";
import { OnboardingWizard } from "./OnboardingWizard";

const byId = (id: string) => `[data-testid="${id}"]`;
const onDone = vi.fn();
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  auth.value = { status: "signed_out", session: null };
  auth.signIn.mockClear();
  onDone.mockClear();
  setFeatureOverridesForTest({ cloud: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  teardown();
  setFeatureOverridesForTest({});
});

function Wizard() {
  return createElement(OnboardingWizard, { settings: useAppData().settings, onDone });
}
const mount = () => act(() => root.render(createElement(Wizard)));
const find = (label: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
const press = (label: string) => click(find(label)!);
const next = () => press(tl("de", "action.next"));
const fillJob = (name: string, rate: string) => {
  setValue(q<HTMLInputElement>("#ob-job"), name);
  setValue(q<HTMLInputElement>("#ob-rate"), rate);
};

describe("Sprache → Job → Speicherort", () => {
  it("Lokalmodus: drei Schritte, Job und Lohn landen im eigenen Namensraum, keine Anmeldung", () => {
    setup({ jobs: [], settings: { onboarded: false, localDemoMode: false } });
    mount();
    expect(q(byId("wizard-progress")).textContent).toContain("Schritt 1 von 3");
    press("English");
    expect(getData().settings.language).toBe("en");
    press("Deutsch");
    next();
    expect(q(byId("wizard-progress")).textContent).toContain("Schritt 2 von 3");
    expect(find(tl("de", "action.next"))!.disabled).toBe(true);
    fillJob(" Café Nord ", "15.5");
    next();
    expect(q(byId("wizard-progress")).textContent).toContain("Schritt 3 von 3");
    expect(find(tl("de", "action.finish"))).toBeUndefined();
    click(q(byId("wizard-local")));

    expect(onDone).toHaveBeenCalledTimes(1);
    expect(auth.signIn).not.toHaveBeenCalled();
    expect(getActiveScope().kind).toBe("demo");
    const { settings, jobs } = getData();
    expect(settings).toMatchObject({ localDemoMode: true, onboarded: true, defaultRate: 15.5 });
    expect(jobs).toMatchObject([{ name: "Café Nord", rate: 15.5, mode: "flex" }]);
    expect(shouldShowOnboardingWizard(settings, jobs)).toBe(false);
    expect(loadOnboardingDraft()).toBeNull();
  });

  it("Fest: Wochentage und Zeiten werden zum Wochenplan", () => {
    setup({ jobs: [], settings: { onboarded: false, localDemoMode: false } });
    mount();
    next();
    fillJob("Büro", "20");
    click([...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Fest"))!);
    const days = [...q(byId("wizard-week")).querySelectorAll("button")];
    click(days[4]!);
    setValue(q<HTMLInputElement>("#ob-start"), "08:00");
    setValue(q<HTMLInputElement>("#ob-end"), "12:30");
    next();
    click(q(byId("wizard-local")));
    const [job] = getData().jobs;
    expect(job).toMatchObject({ mode: "fest", payType: "hourly", weeklyTarget: 16 });
    expect(job!.week!.map((d) => d.active)).toEqual([true, true, true, true, false, false, false]);
    expect(job!.week![0]).toMatchObject({ start: "08:00", end: "12:30", breakMinutes: 30 });
  });

  it("Google: der Entwurf samt Job ist vor der Weiterleitung gesichert, gespeichert wird noch nichts", () => {
    setup({ jobs: [], settings: { onboarded: false, localDemoMode: false } });
    mount();
    next();
    fillJob("Café", "16");
    next();
    click(q(byId("wizard-google")));
    expect(auth.signIn).toHaveBeenCalledWith("google");
    expect(loadOnboardingDraft()).toMatchObject({
      step: WIZARD_STEP_INDEX.data,
      job: { name: "Café", rate: "16" },
    });
    expect(getData().jobs).toEqual([]);
    expect(getData().settings.onboarded).toBe(false);
  });

  it("nach der Anmeldung: kein Google-Knopf mehr, Fertig legt den Job an", () => {
    auth.value = { status: "signed_in", session: { user: { email: "a@example.org" } } };
    setup({ jobs: [], settings: { onboarded: false, localDemoMode: false } });
    saveOnboardingDraft({
      step: WIZARD_STEP_INDEX.data,
      job: { ...emptyJobDraft(15), name: "Café", rate: "16" },
    });
    mount();
    expect(has(byId("wizard-google"))).toBe(false);
    expect(has(byId("wizard-local"))).toBe(false);
    expect(host.textContent).toContain("a@example.org");
    press(tl("de", "action.finish"));
    expect(getData().jobs).toMatchObject([{ name: "Café", rate: 16 }]);
    expect(getData().settings.onboarded).toBe(true);
  });

  it("erneute Einrichtung mit gleichem Jobnamen legt keinen doppelten Job an", () => {
    setFeatureOverridesForTest({ cloud: false });
    setup({
      jobs: [{ id: "j1", name: "Café", color: "#000", mode: "flex", rate: 15 }],
      settings: { onboarded: false, localDemoMode: false },
    });
    mount();
    next();
    fillJob("Café", "15");
    next();
    expect(has(byId("wizard-google"))).toBe(false);
    press(tl("de", "action.finish"));
    expect(getData().jobs).toHaveLength(1);
  });

  it("nur Google, kein Apple", () => {
    setup({ jobs: [], settings: { onboarded: false, localDemoMode: false } });
    mount();
    expect(has(byId("wizard-returning"))).toBe(true);
    expect(host.textContent).not.toMatch(/Apple/);
  });
});
