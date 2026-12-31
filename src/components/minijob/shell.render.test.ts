import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: "/", sync: {} as Record<string, unknown> }));

vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  type Props = Record<string, unknown> & {
    to: string;
    activeProps?: object;
    inactiveProps?: object;
  };
  return {
    useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
      select({ location: { pathname: mocks.pathname } }),
    Link: ({ to, activeProps, inactiveProps, activeOptions: _a, onClick, ...rest }: Props) =>
      h("a", {
        href: to,
        ...rest,
        ...(to === mocks.pathname ? activeProps : inactiveProps),
        onClick: (event: Event) => {
          event.preventDefault();
          (onClick as (() => void) | undefined)?.();
        },
      }),
  };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({ status: "signed_in", session: { user: { email: "a@example.org" } } }),
}));
vi.mock("@/lib/minijob/cloud", async (original) => ({
  ...(await original<typeof import("@/lib/minijob/cloud")>()),
  useSyncState: () => mocks.sync,
}));

import { tl } from "@/lib/i18n";
import { requestedSettingsTab } from "@/lib/minijob/settings-tab";
import { getData, replaceAll, startTimer } from "@/lib/minijob/store";

import { BottomDock } from "./BottomDock";
import { DynamicIslandBar } from "./DynamicIslandBar";
import { WorkTimer } from "./WorkTimer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOCAL = {
  status: "idle",
  pending: false,
  message: null,
  lastSyncedAt: null,
  signedIn: false,
  consentStatus: "not_asked",
  vaultUnlocked: false,
  vaultId: null,
  pendingPlaintextMigration: false,
};
const CLOUD = { ...LOCAL, signedIn: true, consentStatus: "granted", vaultId: "v" };

let container: HTMLDivElement;
let root: Root;
const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const byLabel = (label: string) => $(`[aria-label="${label}"]`);
const render = (node: ReturnType<typeof createElement>) => act(() => root.render(node));

beforeEach(() => {
  mocks.pathname = "/";
  mocks.sync = LOCAL;
  replaceAll({
    shifts: [],
    jobs: [{ id: "J", name: "Café", color: "#123456", rate: 15 }],
    settings: { language: "de", activeJobId: "J" },
  } as never);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  localStorage.clear();
});

describe("DynamicIslandBar", () => {
  it("lokal: Link zu den Einstellungen", () => {
    render(createElement(DynamicIslandBar));
    expect(container.textContent).toBe("Lokal");
    expect($("a.island").getAttribute("href")).toBe("/einstellungen");
  });

  it("E2E Aktiv: öffnet die Cloud-Einstellungen", () => {
    mocks.sync = { ...CLOUD, status: "synced", vaultUnlocked: true };
    render(createElement(DynamicIslandBar));
    expect(container.textContent).toBe("E2E Aktiv");
    act(() => $("a.island").click());
    expect(requestedSettingsTab()).toBe("konto");
  });

  it("Tresor gesperrt: Klick öffnet den regulären Entsperr-Dialog", async () => {
    mocks.sync = { ...CLOUD, status: "locked" };
    render(createElement(DynamicIslandBar));
    expect(container.textContent).toBe("Tresor gesperrt");
    expect($("[role=dialog]")).toBeNull();
    act(() => $("button.island").click());
    await vi.waitFor(() => expect($("[role=dialog] input[type=password]")).not.toBeNull(), 5000);
  });

  it("Stempeluhr: Tick, Verdienst, Pause, Fortsetzen, Stopp", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T08:00:00"));
    startTimer("J");
    render(createElement(DynamicIslandBar));
    const clock = () => $("[role=timer]").textContent;
    const earnings = () => $("[data-testid=island-earnings]").textContent;
    expect(clock()).toBe("00:00:00");
    act(() => vi.advanceTimersByTime(1000));
    expect(clock()).toBe("00:00:01");
    act(() => vi.advanceTimersByTime(3_599_000));
    expect(clock()).toBe("01:00:00");
    expect(earnings()).toMatch(/15,00/);

    act(() => byLabel(tl("de", "island.pause")).click());
    act(() => vi.advanceTimersByTime(600_000));
    expect(clock()).toBe("01:00:00");
    expect(earnings()).toMatch(/15,00/);
    act(() => byLabel(tl("de", "island.resume")).click());
    act(() => vi.advanceTimersByTime(60_000));
    expect(clock()).toBe("01:01:00");

    act(() => byLabel(tl("de", "island.stop")).click());
    expect(container.textContent).toBe("Lokal");
    expect(getData().shifts).toMatchObject([{ start: "08:00", end: "09:11", breakMinutes: 10 }]);
  });
});

describe("WorkTimer auf der Übersicht", () => {
  const card = () => {
    const { timer, jobs, settings } = getData();
    return createElement(WorkTimer, { timer: timer ?? null, jobs, settings });
  };
  it("startet mit einem Tipp und zeigt Uhr und Stopp danach nicht doppelt", () => {
    render(card());
    act(() => container.querySelector("button")!.click());
    expect(getData().timer?.jobId).toBe("J");
    render(card());
    expect(container.textContent).toContain(tl("de", "timer.runningAbove"));
    expect(container.textContent).not.toMatch(/\d\d:\d\d:\d\d/);
    act(() => container.querySelector("button")!.click());
    expect(getData().timer?.breakMinutes).toBe(15);
  });
});

describe("BottomDock", () => {
  const links = () => [...container.querySelectorAll("a")];

  it("vier Bereiche, aktuelle Seite markiert", () => {
    mocks.pathname = "/jobs";
    render(createElement(BottomDock, { uiMode: "standard" }));
    expect(links().map((a) => [a.getAttribute("href"), a.textContent])).toEqual([
      ["/", "Heute"],
      ["/statistik", "Einblick"],
      ["/jobs", "Jobs"],
      ["/einstellungen", "Mehr"],
    ]);
    expect(links().map((a) => a.getAttribute("aria-current"))).toEqual([null, null, "page", null]);
  });

  it("Dokumente gehören sichtbar zu „Einblick“, gelten dort aber nicht als aktuelle Seite", () => {
    mocks.pathname = "/dokumente";
    render(createElement(BottomDock, { uiMode: "standard" }));
    expect(links()[1]!.className).toContain("text-primary");
    expect(links()[1]!.hasAttribute("aria-current")).toBe(false);
  });

  it("Modus „Einfach“ blendet Jobs weiterhin aus", () => {
    render(createElement(BottomDock, { uiMode: "simple" }));
    expect(links().map((a) => a.getAttribute("href"))).toEqual([
      "/",
      "/statistik",
      "/einstellungen",
    ]);
  });

  it("„+“ öffnet den Dialog für einen neuen Eintrag", async () => {
    mocks.pathname = "/einstellungen";
    render(createElement(BottomDock, { uiMode: "standard" }));
    act(() => byLabel(tl("de", "dock.newEntry")).click());
    await vi.waitFor(() => expect($("[role=dialog]")).not.toBeNull(), 10_000);
    expect($("[role=dialog]").textContent).toContain(tl("de", "shift.newTitle"));
  }, 15_000);
});
