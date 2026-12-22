/**
 * D-29: v1.0 ohne Cloud. Einstellungen: kein Tab „Konto“, kein Google-Login, kein Sync-Status.
 * Dokumente: kein Upload-Formular, Hinweis „keine Dateiablage“. Mit Flag true (v1.1) ist alles wieder da.
 */
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ data: null as unknown }));
const supabaseTouched = vi.hoisted(() => ({ count: 0 }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ children }: { children?: unknown }) => children,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: new Proxy(
    {},
    {
      get() {
        supabaseTouched.count += 1;
        throw new Error("supabase not available in test");
      },
    },
  ),
}));
vi.mock("@/lib/minijob/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minijob/store")>();
  return { ...actual, useAppData: () => state.data };
});

import { tl } from "@/lib/i18n";
import { B4_JOBS, B4_SETTINGS } from "@/lib/minijob/__fixtures__/stats-legal-limit";
import { setFeatureOverridesForTest } from "@/lib/minijob/feature-flags";

import { Route as DocsRoute } from "./dokumente";
import { Route as SettingsRoute } from "./einstellungen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const comp = (r: unknown) => (r as { options: { component: ComponentType } }).options.component;
const SettingsPage = comp(SettingsRoute);
const DocsPage = comp(DocsRoute);

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setFeatureOverridesForTest({ cloud: false });
  supabaseTouched.count = 0;
  state.data = {
    shifts: [],
    jobs: [B4_JOBS[0]],
    customers: [],
    projects: [],
    payments: [],
    orders: [],
    objects: [],
    settings: { ...B4_SETTINGS },
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  setFeatureOverridesForTest({});
});

describe("v1.0 ohne Cloud (D-29)", () => {
  it("Einstellungen: kein Konto-Tab, kein Google, kein Supabase-Zugriff", () => {
    act(() => root.render(createElement(SettingsPage)));
    const text = container.textContent ?? "";
    expect(text).not.toContain(tl("de", "set.tabs.account"));
    expect(text).not.toContain(tl("de", "set.account.signIn.google"));
    expect(container.querySelector('[role="tab"][data-state]')).not.toBeNull();
    // C5/D-31: dauerhafter Datenhinweis + Standort-Einwilligung in den Einstellungen
    expect(container.querySelector('[data-testid="local-data-notice"]')).not.toBeNull();
    expect(text).toContain(tl("de", "set.localData.hint"));
    expect(container.querySelector('[data-testid="geo-consent-status"]')).not.toBeNull();
    expect(supabaseTouched.count).toBe(0);
  });

  it("Dokumente: kein Upload-Formular, Hinweis ohne Dateiablage", () => {
    act(() => root.render(createElement(DocsPage)));
    const text = container.textContent ?? "";
    expect(text).toContain(tl("de", "doc.localOnly"));
    expect(text).not.toContain(tl("de", "doc.upload"));
    expect(supabaseTouched.count).toBe(0);
  });

  it("mit Cloud-Flag true (v1.1) erscheint der Konto-Tab wieder", () => {
    setFeatureOverridesForTest({ cloud: true });
    act(() => {
      try {
        root.render(createElement(SettingsPage));
      } catch {
        /* Supabase ist im Test nicht verfügbar */
      }
    });
    expect(container.textContent ?? "").toContain(tl("de", "set.tabs.account"));
  });
});
