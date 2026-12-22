import { t } from "@/lib/i18n";

import { StaleSyncError } from "./cloud";
import {
  EnvelopeCorruptError,
  InvalidPassphraseError,
  InvalidRecoveryKeyError,
  RollbackDetectedError,
  VaultLockedError,
} from "./crypto/envelope";

/** Maps typed E2E crypto errors to localized UI strings (never leaks English defaults to toasts). */
export function localizedCryptoError(error: unknown): string | null {
  if (error instanceof VaultLockedError) return t("cloud.vault.lockedError");
  if (error instanceof InvalidPassphraseError) return t("cloud.vault.invalidPassphrase");
  if (error instanceof InvalidRecoveryKeyError) return t("cloud.vault.invalidRecovery");
  if (error instanceof EnvelopeCorruptError) return t("cloud.vault.corruptError");
  if (error instanceof RollbackDetectedError) return t("cloud.vault.rollbackError");
  return null;
}

/**
 * Fehlertext für manuelle Sync-Aktionen (Sichern/Wiederherstellen/Konflikt).
 * `null` = still bleiben: StaleSyncError bedeutet, dass Konto/Namensraum
 * während des Abgleichs gewechselt hat – das ist kein Fehler des Nutzers und
 * der neue Namensraum hat seinen eigenen Sync-Status.
 */
export function syncActionErrorMessage(error: unknown, fallback: string): string | null {
  if (error instanceof StaleSyncError) return null;
  const cryptoMsg = localizedCryptoError(error);
  if (cryptoMsg) return cryptoMsg;
  return error instanceof Error && error.message ? error.message : fallback;
}
