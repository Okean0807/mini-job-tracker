import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  location: { pathname: "/einstellungen", searchStr: "?shared-backup=1" },
  navigate: vi.fn(async () => undefined),
  take: vi.fn(),
  replaceAll: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: mocks.location }),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/lib/minijob/share-target", async (original) => ({
  ...(await original<typeof import("@/lib/minijob/share-target")>()),
  takeSharedBackup: mocks.take,
}));
vi.mock("@/lib/minijob/store", async (original) => ({
  ...(await original<typeof import("@/lib/minijob/store")>()),
  replaceAll: mocks.replaceAll,
}));

import { t } from "@/lib/i18n";
import { SHARE_MAX_BYTES } from "@/lib/minijob/share-target";
import { SharedBackupImport } from "./SharedBackupImport";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const backup = () => new Blob([JSON.stringify({ shifts: [{ id: "s1" }], jobs: [] })]);

async function open(search: string) {
  mocks.location = { pathname: "/einstellungen", searchStr: search };
  await act(async () => root.render(createElement(SharedBackupImport)));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.take.mockResolvedValue(null);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("SharedBackupImport", () => {
  it("does nothing without the parameter", async () => {
    await open("");
    expect(mocks.take).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("cleans the URL, asks first and imports after confirmation", async () => {
    mocks.take.mockResolvedValue(backup());
    await open("?shared-backup=1");
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/einstellungen",
      search: {},
      replace: true,
    });
    await vi.waitFor(() => expect(byId("shared-backup-dialog")).not.toBeNull());
    expect(byId("shared-backup-dialog")?.textContent).toContain(
      t("cloud.history.summary", { jobs: 0, entries: 1 }),
    );
    expect(mocks.replaceAll).not.toHaveBeenCalled();
    await act(async () => byId("shared-backup-dialog-ok")?.click());
    await vi.waitFor(() => expect(mocks.replaceAll).toHaveBeenCalledTimes(1));
    await vi.waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith(t("set.localBackup.restored")),
    );
  });

  it("cancel imports nothing", async () => {
    mocks.take.mockResolvedValue(backup());
    await open("?shared-backup=1");
    await vi.waitFor(() => expect(byId("shared-backup-dialog-cancel")).not.toBeNull());
    await act(async () => byId("shared-backup-dialog-cancel")?.click());
    expect(byId("shared-backup-dialog")).toBeNull();
    expect(mocks.replaceAll).not.toHaveBeenCalled();
  });

  it.each([
    ["empty cache", "?shared-backup=1", null, "share.missing"],
    ["not JSON", "?shared-backup=1", new Blob(["{kaputt"]), "set.localBackup.invalid"],
    ["foreign JSON", "?shared-backup=1", new Blob(['{"a":1}']), "set.localBackup.invalid"],
    ["too large (service worker)", "?shared-backup=too-large", null, "share.tooLarge"],
    ["not received", "?shared-backup=error", null, "share.missing"],
  ])("%s -> message, no dialog", async (_name, search, file, key) => {
    mocks.take.mockResolvedValue(file);
    await open(search);
    const message = t(key, { mb: SHARE_MAX_BYTES / 1024 / 1024 });
    await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledWith(message));
    expect(mocks.take).toHaveBeenCalledTimes(1);
    expect(byId("shared-backup-dialog")).toBeNull();
    expect(mocks.replaceAll).not.toHaveBeenCalled();
  });
});
