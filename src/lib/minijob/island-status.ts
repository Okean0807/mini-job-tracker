import type { SyncState } from "./cloud";

export type IslandStatus = "local" | "active" | "locked" | "syncing" | "offline" | "problem";

/** Zustand der ruhenden Kapsel. „E2E aktiv“ nur bei erteilter Einwilligung und offenem Tresor. */
export function islandStatus(
  sync: Pick<SyncState, "status" | "signedIn" | "consentStatus" | "vaultUnlocked" | "vaultId">,
  cloudEnabled: boolean,
): IslandStatus {
  if (!cloudEnabled || !sync.signedIn || sync.consentStatus !== "granted") return "local";
  if (sync.status === "error" || sync.status === "conflict") return "problem";
  if (sync.vaultUnlocked) return sync.status === "offline" ? "offline" : "active";
  if (sync.status === "syncing") return "syncing";
  return sync.status === "locked" || sync.vaultId ? "locked" : "local";
}
