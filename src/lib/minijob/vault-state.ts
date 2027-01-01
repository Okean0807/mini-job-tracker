import type { SyncState } from "./cloud";

/** Was in der Cloud liegt: unbekannt (noch nicht gelesen), kein Tresor (leer oder Klartext vor v1.1) oder E2E-Umschlag. */
export type CloudVaultPresence = "unknown" | "none" | "encrypted";

/** In der Cloud gibt es keinen Tresor: kein Passwort kann passen, er muss erst eingerichtet werden. */
export class CloudVaultMissingError extends Error {
  constructor() {
    super("No encrypted vault in the cloud");
    this.name = "CloudVaultMissingError";
  }
}

/** Ein Tresor existiert schon: entsperren statt einen zweiten anlegen. */
export class CloudVaultExistsError extends Error {
  constructor() {
    super("An encrypted vault already exists in the cloud");
    this.name = "CloudVaultExistsError";
  }
}

export class SessionExpiredError extends Error {
  constructor() {
    super("Session expired");
    this.name = "SessionExpiredError";
  }
}

/** „Einrichten“ statt „Entsperren“. Eine lokale Tresor-ID allein belegt keinen Tresor in der Cloud. */
export function vaultSetupNeeded(
  sync: Pick<SyncState, "status" | "vaultUnlocked" | "vaultId" | "cloudVault">,
): boolean {
  if (sync.vaultUnlocked || sync.cloudVault === "encrypted") return false;
  if (sync.cloudVault === "none") return true;
  return !sync.vaultId && sync.status !== "locked";
}

export function vaultStatusKey(
  sync: Pick<
    SyncState,
    "status" | "vaultUnlocked" | "vaultId" | "cloudVault" | "pendingPlaintextMigration"
  >,
): string {
  if (sync.vaultUnlocked) return "cloud.vault.statusUnlocked";
  if (!vaultSetupNeeded(sync)) return "cloud.vault.statusLocked";
  return sync.pendingPlaintextMigration ? "cloud.vault.statusPlaintext" : "cloud.vault.statusSetup";
}

const KEY_BY_NAME: Record<string, string> = {
  InvalidPassphraseError: "cloud.vault.invalidPassphrase",
  InvalidRecoveryKeyError: "cloud.vault.invalidRecovery",
  EnvelopeCorruptError: "cloud.vault.corruptError",
  RollbackDetectedError: "cloud.vault.rollbackError",
  CloudVaultMissingError: "cloud.vault.missingError",
  CloudVaultExistsError: "cloud.vault.existsError",
  SessionExpiredError: "cloud.vault.sessionError",
  CasStaleError: "set.account.cloud.sync.conflictFirstSync",
  TimeoutError: "error.syncTimeout",
};

function field(error: unknown, name: "name" | "code" | "message"): string {
  if (typeof error !== "object" || error === null) return "";
  const value = (error as Record<string, unknown>)[name];
  return typeof value === "string" ? value : "";
}

/** i18n-Schlüssel der konkreten Ursache; die allgemeine Meldung nur für wirklich Unbekanntes. */
export function vaultErrorKey(error: unknown): string {
  const known = KEY_BY_NAME[field(error, "name")];
  if (known) return known;
  const message = field(error, "message");
  if (/^PGRST30\d$/.test(field(error, "code")) || /\bjwt\b/i.test(message)) {
    return "cloud.vault.sessionError";
  }
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (offline || /failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return "cloud.vault.networkError";
  }
  return "error.sync";
}
