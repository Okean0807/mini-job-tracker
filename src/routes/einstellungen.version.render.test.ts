import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ data: null as unknown }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ children }: { children?: unknown }) => children,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/minijob/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minijob/store")>();
  return { ...actual, useAppData: () => state.data };
});

import { B4_JOBS, B4_SETTINGS } from "@/lib/minijob/__fixtures__/stats-legal-limit";
import { setFeatureOverridesForTest } from "@/lib/minijob/feature-flags";
import { getData, replaceAll } from "@/lib/minijob/store";

import { Route as SettingsRoute } from "./einstellungen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SettingsPage = (SettingsRoute as { options: { component: ComponentType } }).options.component;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setFeatureOverridesForTest({ cloud: false });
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

function openDesignTab() {
  const tab = [...container.querySelectorAll<HTMLElement>('[role="tab"]')].find((el) =>
    el.textContent?.includes("Design"),
  );
  act(() => {
    tab?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
}

describe("Einstellungen Großschrift-Modus (v1.3.0)", () => {
  it("Schalter im Design-Tab schaltet die Einstellung ein", () => {
    replaceAll({ shifts: [], jobs: [], settings: { language: "de" } } as never);
    act(() => root.render(createElement(SettingsPage)));
    openDesignTab();
    const toggle = [...container.querySelectorAll<HTMLElement>('[role="switch"]')].find((el) =>
      el.parentElement?.textContent?.includes("Großschrift-Modus"),
    );
    expect(toggle?.getAttribute("aria-checked")).toBe("false");
    act(() => toggle?.click());
    expect(getData().settings.largeText).toBe(true);
  });
});

describe("Einstellungen Stilauswahl (v1.4.0)", () => {
  it("zeigt drei Stile, markiert den aktiven und speichert mit einem Tipp", () => {
    replaceAll({ shifts: [], jobs: [], settings: { language: "de" } } as never);
    state.data = { ...getData() };
    act(() => root.render(createElement(SettingsPage)));
    openDesignTab();
    const buttons = [
      ...container.querySelectorAll<HTMLElement>('[data-testid="design-style-picker"] button'),
    ];
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(buttons[0]?.textContent).toContain("Ruhiger Fintech");
    expect(buttons[1]?.textContent).toContain("Warmes Tagebuch");
    expect(buttons[2]?.textContent).toContain("Bento-Dashboard");
    act(() => buttons[2]?.click());
    expect(getData().settings.designStyle).toBe("bento");
  });
});

describe("Einstellungen version footer (v2.0.0)", () => {
  it("renders MiniJob Tracker · v2.0.0 matching package.json", () => {
    const pkg = JSON.parse(
      readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../package.json"), "utf8"),
    ) as { version?: string };
    expect(pkg.version).toBe("2.0.0");

    act(() => root.render(createElement(SettingsPage)));
    const el = container.querySelector('[data-testid="app-version"]');
    expect(el?.textContent).toBe("MiniJob Tracker · v2.0.0");
  });
});
