import { afterEach, describe, expect, it } from "vitest";

import { tl } from "@/lib/i18n";

import {
  EnvelopeCorruptError,
  InvalidPassphraseError,
  InvalidRecoveryKeyError,
  RollbackDetectedError,
  VaultLockedError,
} from "./crypto/envelope";
import { updateSettings } from "./store";
import { syncActionErrorMessage } from "./sync-action-error";

afterEach(() => {
  updateSettings({ language: "de" });
});

describe("syncActionErrorMessage crypto localization (v1.1.1)", () => {
  it("maps VaultLockedError and other E2E errors to localized messages instead of English defaults", () => {
    updateSettings({ language: "de" });
    expect(syncActionErrorMessage(new VaultLockedError(), "fallback")).toBe(
      tl("de", "cloud.vault.lockedError"),
    );
    expect(syncActionErrorMessage(new EnvelopeCorruptError(), "fallback")).toBe(
      tl("de", "cloud.vault.corruptError"),
    );
    expect(syncActionErrorMessage(new RollbackDetectedError(), "fallback")).toBe(
      tl("de", "cloud.vault.rollbackError"),
    );
    expect(syncActionErrorMessage(new InvalidPassphraseError(), "fallback")).toBe(
      tl("de", "cloud.vault.invalidPassphrase"),
    );
    expect(syncActionErrorMessage(new InvalidRecoveryKeyError(), "fallback")).toBe(
      tl("de", "cloud.vault.invalidRecovery"),
    );

    updateSettings({ language: "ru" });
    expect(syncActionErrorMessage(new VaultLockedError(), "fallback")).toBe(
      tl("ru", "cloud.vault.lockedError"),
    );
  });
});
