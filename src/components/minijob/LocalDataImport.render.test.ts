import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  discard: vi.fn(),
  decline: vi.fn(),
  prompts: [] as string[],
  success: vi.fn(),
}));

const CANDIDATE = { counts: { shifts: 3, jobs: 1, docs: 0 } };

vi.mock("sonner", () => ({ toast: { success: mocks.success, error: vi.fn() } }));
vi.mock("@/lib/minijob/cloud", () => ({ useSyncState: () => ({ signedIn: true }) }));
vi.mock("@/lib/minijob/import-offers", () => ({ readImportDecision: () => null }));
vi.mock("@/lib/minijob/storage-scope", async (original) => ({
  ...(await original<typeof import("@/lib/minijob/storage-scope")>()),
  scopeSuffix: () => "u:1",
}));
vi.mock("@/lib/minijob/local-data-import", () => ({
  declineImport: mocks.decline,
  discardLegacyData: mocks.discard,
  findCandidate: () => CANDIDATE,
  findDemoCandidate: () => CANDIDATE,
  findLegacyCandidate: () => CANDIDATE,
  canDiscardLegacy: () => true,
  importLocalData: vi.fn(),
  pendingPromptSources: () => mocks.prompts,
}));

import { t } from "@/lib/i18n";
import { LocalDataImportPrompt, LocalDataImportSection } from "./LocalDataImport";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const nativeConfirm = vi.fn(() => true);
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = async (id: string) => {
  expect(byId(id), id).not.toBeNull();
  await act(async () => byId(id)?.click());
};
const render = async (component: ComponentType) => {
  await act(async () => root.render(createElement(component)));
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prompts = [];
  vi.stubGlobal("confirm", nativeConfirm);
  window.confirm = nativeConfirm;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("deleting old local data", () => {
  it("asks in an AlertDialog, never via window.confirm; cancel keeps the data", async () => {
    await render(LocalDataImportSection);
    await click("legacy-discard-btn");
    expect(byId("legacy-discard-dialog")?.getAttribute("role")).toBe("alertdialog");
    expect(byId("legacy-discard-dialog")?.textContent).toContain(t("local.section.discardConfirm"));
    await click("legacy-discard-dialog-cancel");
    expect(byId("legacy-discard-dialog")).toBeNull();
    expect(mocks.discard).not.toHaveBeenCalled();

    await click("legacy-discard-btn");
    await click("legacy-discard-dialog-ok");
    expect(mocks.discard).toHaveBeenCalledTimes(1);
    expect(mocks.success).toHaveBeenCalledWith(t("local.section.discarded"));
    expect(nativeConfirm).not.toHaveBeenCalled();
  });
});

describe("Mit leerem Konto starten", () => {
  it("settings: cancel changes nothing, confirm declines the test data", async () => {
    await render(LocalDataImportSection);
    await click("demo-empty-account-btn");
    expect(byId("empty-account-dialog")?.textContent).toContain(t("local.import.demo.emptyBody"));
    await click("empty-account-dialog-cancel");
    expect(mocks.decline).not.toHaveBeenCalled();
    await click("demo-empty-account-btn");
    await click("empty-account-dialog-ok");
    expect(mocks.decline).toHaveBeenCalledWith("demo");
  });

  it("login prompt: same confirmation, cancel returns to the choice", async () => {
    mocks.prompts = ["demo"];
    await render(LocalDataImportPrompt);
    await click("demo-prompt-empty-btn");
    expect(mocks.decline).not.toHaveBeenCalled();
    await click("empty-account-dialog-cancel");
    expect(mocks.decline).not.toHaveBeenCalled();
    await click("demo-prompt-empty-btn");
    await click("empty-account-dialog-ok");
    expect(mocks.decline).toHaveBeenCalledWith("demo");
    expect(byId("empty-account-dialog")).toBeNull();
  });
});
