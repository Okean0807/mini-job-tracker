/**
 * D-23: Premium ist entfernt. Auch bei settings.premium=false (und mit bereits einem Job) lässt sich
 * ein weiterer Job anlegen: Klick auf „Job hinzufügen" öffnet den Dialog, es gibt keinen Hinweis-Toast
 * und kein Premium-Badge.
 */
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ data: null as unknown }));
const toastMock = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ children }: { children?: unknown }) => children,
}));
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/lib/minijob/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/minijob/store")>();
  return { ...actual, useAppData: () => state.data };
});

import { tl } from "@/lib/i18n";
import { B4_JOBS, B4_SETTINGS } from "@/lib/minijob/__fixtures__/stats-legal-limit";
import { Route } from "./jobs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const JobsPage = (Route as unknown as { options: { component: ComponentType } }).options.component;
const norm = (s: string) => s.replace(/\s+/g, " ").trim();

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

describe("Jobs: mehrere Jobs ohne Premium", () => {
  it('premium=false, ein Job vorhanden: „Job hinzufügen" öffnet den Dialog ohne Toast, ohne Badge', () => {
    state.data = {
      shifts: [],
      jobs: [B4_JOBS[0]],
      customers: [],
      projects: [],
      payments: [],
      orders: [],
      objects: [],
      settings: { ...B4_SETTINGS, premium: false },
    };
    act(() => {
      root.render(createElement(JobsPage));
    });
    const label = tl("de", "job.add");
    const btn = [...container.querySelectorAll("button")].find((b) =>
      norm(b.textContent ?? "").includes(label),
    );
    expect(btn, "Button fehlt").toBeTruthy();
    expect(norm(btn!.textContent ?? "")).toBe(label);
    act(() => {
      btn!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(toastMock.error).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy();
  });
});
