import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sync: { consentStatus: "granted", vaultUnlocked: true },
  list: { status: "idle", items: [] as unknown[] },
  load: vi.fn(async () => []),
  preview: vi.fn(),
  restore: vi.fn(async () => undefined),
  importFile: vi.fn(async () => "restored"),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/lib/minijob/cloud", () => ({
  useSyncState: () => mocks.sync,
  listBackupSnapshots: mocks.load,
  previewBackupSnapshot: mocks.preview,
  restoreBackupSnapshot: mocks.restore,
}));
vi.mock("@/lib/minijob/cloud-snapshots", () => ({ useSnapshotListState: () => mocks.list }));
vi.mock("@/lib/minijob/sync-action-error", () => ({
  syncActionErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@/lib/minijob/local-backup-restore", () => ({
  restoreLocalBackupFile: mocks.importFile,
}));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));

import { t } from "@/lib/i18n";
import { BackupHistory } from "./BackupHistory";
import { JsonBackupImportButton } from "./JsonBackupImport";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SNAPSHOT = {
  id: "s1",
  created_at: "2026-12-20T10:15:00.000Z",
  reason: "auto_daily",
  source_rev: 4,
};

let container: HTMLDivElement;
let root: Root;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const click = async (el: HTMLElement | null) => {
  expect(el).not.toBeNull();
  await act(async () => el?.click());
};
const render = async () => {
  await act(async () =>
    root.render(createElement(BackupHistory, { busy: false, setBusy: () => undefined })),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sync = { consentStatus: "granted", vaultUnlocked: true };
  mocks.list = { status: "ready", items: [SNAPSHOT] };
  mocks.preview.mockResolvedValue({
    jobsCount: 2,
    entriesCount: 17,
    dateRange: { from: "2026-11-01", to: "2026-12-19" },
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("BackupHistory", () => {
  it("is hidden without Art. 9 consent", async () => {
    mocks.sync = { consentStatus: "withdrawn", vaultUnlocked: true };
    await render();
    expect(container.innerHTML).toBe("");
  });

  it("is collapsed by default and loads only when opened", async () => {
    mocks.list = { status: "idle", items: [] };
    await render();
    expect(byId("backup-history-toggle")?.getAttribute("aria-expanded")).toBe("false");
    expect(mocks.load).not.toHaveBeenCalled();
    await click(byId("backup-history-toggle"));
    expect(mocks.load).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(t("cloud.history.loading"));
  });

  it("shows empty, error and locked states", async () => {
    mocks.list = { status: "ready", items: [] };
    await render();
    await click(byId("backup-history-toggle"));
    expect(container.textContent).toContain(t("cloud.history.empty"));
    mocks.list = { status: "error", items: [] };
    await render();
    expect(container.textContent).toContain(t("cloud.history.loadError"));
    mocks.list = { status: "ready", items: [SNAPSHOT] };
    mocks.sync = { consentStatus: "granted", vaultUnlocked: false };
    await render();
    expect(byId("backup-history-locked")).not.toBeNull();
    expect(byId("backup-history-item")?.querySelector("button")?.disabled).toBe(true);
  });

  it("previews first and restores only after confirmation", async () => {
    await render();
    await click(byId("backup-history-toggle"));
    const item = byId("backup-history-item");
    expect(item?.textContent).toContain(t("cloud.history.reason.auto_daily"));
    await click(item?.querySelector("button") ?? null);
    expect(mocks.preview).toHaveBeenCalledWith("s1");
    expect(byId("backup-history-summary")?.textContent).toBe(
      t("cloud.history.summary", { jobs: 2, entries: 17 }),
    );
    expect(document.body.textContent).toContain(t("cloud.history.warning"));
    expect(mocks.restore).not.toHaveBeenCalled();
    await click(byId("backup-history-confirm"));
    expect(mocks.restore).toHaveBeenCalledWith("s1");
    expect(mocks.success).toHaveBeenCalledWith(t("cloud.history.restored"));
  });

  it("reports a failed preview and opens no dialog", async () => {
    mocks.preview.mockRejectedValue(new Error("x"));
    await render();
    await click(byId("backup-history-toggle"));
    await click(byId("backup-history-item")?.querySelector("button") ?? null);
    expect(mocks.error).toHaveBeenCalled();
    expect(byId("backup-history-confirm")).toBeNull();
  });
});

describe("JsonBackupImportButton", () => {
  it("passes the chosen .json file to the shared import handler", async () => {
    await act(async () => root.render(createElement(JsonBackupImportButton)));
    expect(byId("json-quick-import-btn")?.textContent).toContain(t("local.section.jsonImport"));
    const input = byId("json-quick-import-input") as HTMLInputElement;
    expect(input.accept).toContain(".json");
    const file = new File(["{}"], "backup.json", { type: "application/json" });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(mocks.importFile).toHaveBeenCalledWith(file);
    expect(mocks.success).toHaveBeenCalledWith(t("set.localBackup.restored"));
  });
});
