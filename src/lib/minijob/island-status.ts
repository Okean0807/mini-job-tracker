import type { SyncState } from "./cloud";
import { vaultSetupNeeded } from "./vault-state";

export type IslandStatus =
  "local" | "active" | "locked" | "setup" | "syncing" | "offline" | "problem";

/** Zustand der ruhenden Kapsel. „E2E aktiv“ nur bei erteilter Einwilligung und offenem Tresor. */
export function islandStatus(
  sync: Pick<
    SyncState,
    "status" | "signedIn" | "consentStatus" | "vaultUnlocked" | "vaultId" | "cloudVault"
  >,
  cloudEnabled: boolean,
): IslandStatus {
  if (!cloudEnabled || !sync.signedIn || sync.consentStatus !== "granted") return "local";
  if (sync.status === "error" || sync.status === "conflict") return "problem";
  if (sync.vaultUnlocked) return sync.status === "offline" ? "offline" : "active";
  if (sync.status === "syncing") return "syncing";
  if (sync.cloudVault === "none" && vaultSetupNeeded(sync)) return "setup";
  return sync.status === "locked" || sync.vaultId ? "locked" : "local";
}
