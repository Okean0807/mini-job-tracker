/** T-63: „Entsperren“ oder „Einrichten“ in Konto und Kapsel, gerendert mit gestelltem Sync-Zustand. */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sync: {} as Record<string, unknown>,
  unlock: vi.fn(),
  setup: vi.fn(),
  probe: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({ status: "signed_in", session: { user: { email: "a@example.org" } } }),
}));
vi.mock("@/lib/minijob/cloud", async (original) => ({
  ...(await original<typeof import("@/lib/minijob/cloud")>()),
  useSyncState: () => mocks.sync,
  unlockCloudVault: mocks.unlock,
  setupCloudVault: mocks.setup,
  probeCloudVault: mocks.probe,
  grantCloudConsent: async () => ({ consentEpoch: 1 }),
}));

import { InvalidPassphraseError } from "@/lib/minijob/crypto/envelope";
import { updateSettings } from "@/lib/minijob/store";
import { CloudVaultMissingError } from "@/lib/minijob/vault-state";

import { CloudVaultPanel } from "./CloudVaultControls";
import VaultUnlockHost, { type VaultDialogMode } from "./VaultUnlockHost";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOCKED = {
  status: "locked",
  pending: false,
  message: null,
  lastSyncedAt: 1,
  signedIn: true,
  consentStatus: "granted",
  vaultUnlocked: false,
  vaultId: "v",
  pendingPlaintextMigration: false,
  cloudVault: "encrypted",
};
const PLAINTEXT = {
  ...LOCKED,
  vaultId: null,
  pendingPlaintextMigration: true,
  cloudVault: "none",
};

let container: HTMLDivElement;
let root: Root;
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const click = (sel: string) => act(async () => $(sel)!.click());
const type = (sel: string, value: string) =>
  act(() => {
    const el = $<HTMLInputElement>(sel)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

function Host({ initial }: { initial: VaultDialogMode }) {
  const [mode, setMode] = useState<VaultDialogMode | null>(initial);
  return createElement(VaultUnlockHost, { mode, onModeChange: setMode });
}

beforeEach(() => {
  updateSettings({ language: "de" });
  vi.clearAllMocks();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Konto: CloudVaultPanel", () => {
  it.each([
    ["Umschlag bekannt", LOCKED],
    ["gesperrt ohne lokale Tresor-ID", { ...LOCKED, vaultId: null }],
  ])("Tresor in der Cloud (%s) → „Tresor entsperren“, nicht „einrichten“", async (_n, sync) => {
    mocks.sync = sync;
    act(() => root.render(createElement(CloudVaultPanel, {})));
    expect($("[data-testid=cloud-unlock-vault-btn]")!.textContent).toContain("Tresor entsperren");
    expect($("[data-testid=cloud-setup-vault-btn]")).toBeNull();
    expect(container.textContent).toContain("Tresor gesperrt");
    await click("[data-testid=cloud-unlock-vault-btn]");
    expect($("#vault-unlock-pass")).not.toBeNull();
  });

  it("nur Klartext-Kopie → „einrichten“ mit Erklärung, kein „Tresor gesperrt“", async () => {
    mocks.sync = PLAINTEXT;
    act(() => root.render(createElement(CloudVaultPanel, {})));
    expect($("[data-testid=cloud-unlock-vault-btn]")).toBeNull();
    expect(container.textContent).not.toContain("Tresor gesperrt");
    expect(container.textContent).toContain("ohne Ende-zu-Ende-Verschlüsselung");
    await click("[data-testid=cloud-setup-vault-btn]");
    expect($("[data-testid=vault-plaintext-notice]")).not.toBeNull();
  });

  it.each([
    ["unlock", "#vault-unlock-pass"],
    ["setup", "#vault-setup-pass"],
  ])("nach der Einwilligung entscheidet der Cloud-Stand: %s", async (answer, field) => {
    mocks.sync = { ...LOCKED, consentStatus: "not_asked", vaultId: null, cloudVault: "unknown" };
    mocks.probe.mockResolvedValue(answer);
    act(() => root.render(createElement(CloudVaultPanel, {})));
    await click("[data-testid=cloud-enable-consent-btn]");
    await click("[data-testid=art9-consent-checkbox]");
    await click("[data-testid=art9-consent-activate]");
    await vi.waitFor(() => expect($(field)).not.toBeNull());
  });
});

describe("Kapsel: VaultUnlockHost", () => {
  it("falsches Passwort → Passwortfehler, danach Entsperren schließt den Dialog", async () => {
    mocks.sync = LOCKED;
    mocks.unlock
      .mockRejectedValueOnce(new InvalidPassphraseError())
      .mockResolvedValueOnce(undefined);
    act(() => root.render(createElement(Host, { initial: "unlock" })));
    type("#vault-unlock-pass", "Falsches-Passwort-1");
    await click("[data-testid=vault-unlock-btn]");
    const error = $("[data-testid=vault-unlock-error]")!.textContent!;
    expect(error).toMatch(/Passwort/);
    expect(error).not.toMatch(/Synchronisierung/);
    type("#vault-unlock-pass", "Richtiges-Passwort-1");
    await click("[data-testid=vault-unlock-btn]");
    expect(mocks.unlock).toHaveBeenLastCalledWith(
      expect.objectContaining({ passphrase: "Richtiges-Passwort-1" }),
    );
    await vi.waitFor(() => expect($("#vault-unlock-pass")).toBeNull());
  });

  it.each([
    [new TypeError("Failed to fetch"), /Keine Verbindung/],
    [{ code: "PGRST301", message: "JWT expired" }, /Anmeldung ist abgelaufen/],
  ])("Ursache wird genannt: %s", async (cause, text) => {
    mocks.sync = LOCKED;
    mocks.unlock.mockRejectedValueOnce(cause);
    act(() => root.render(createElement(Host, { initial: "unlock" })));
    await click("[data-testid=vault-unlock-btn]");
    expect($("[data-testid=vault-unlock-error]")!.textContent).toMatch(text);
  });

  it("kein Tresor in der Cloud → weiter zum Einrichten; der Wiederherstellungsschlüssel bleibt sichtbar", async () => {
    mocks.sync = PLAINTEXT;
    mocks.unlock.mockRejectedValueOnce(new CloudVaultMissingError());
    act(() => root.render(createElement(Host, { initial: "unlock" })));
    await click("[data-testid=vault-unlock-btn]");
    await vi.waitFor(() => expect($("#vault-setup-pass")).not.toBeNull());

    mocks.setup.mockImplementationOnce(async () => {
      mocks.sync = { ...PLAINTEXT, vaultUnlocked: true, vaultId: "n", status: "idle" };
      return { vaultId: "n", recoveryKey: "ABCDE-FGHIJ" };
    });
    type("#vault-setup-pass", "Neues-Passwort-2026");
    type("#vault-setup-confirm", "Neues-Passwort-2026");
    await click("[data-testid=vault-create-btn]");
    expect($("[data-testid=vault-recovery-key]")!.textContent).toBe("ABCDE-FGHIJ");
  });
});
