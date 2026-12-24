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

describe("Einstellungen version footer (v1.2.0)", () => {
  it("renders MiniJob Tracker · v1.2.0 matching package.json", () => {
    const pkg = JSON.parse(
      readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../package.json"), "utf8"),
    ) as { version?: string };
    expect(pkg.version).toBe("1.2.0");

    act(() => root.render(createElement(SettingsPage)));
    const el = container.querySelector('[data-testid="app-version"]');
    expect(el?.textContent).toBe("MiniJob Tracker · v1.2.0");
  });
});
