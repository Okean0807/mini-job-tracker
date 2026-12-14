/**
 * Art. 9 Abs. 2 lit. a DSGVO cloud consent types and hashing helper (T-45).
 */

export const CLOUD_CONSENT_POLICY_VERSION = "v1.1-art9-2026-12";

export type CloudConsentStatus =
  "not_asked" | "declined" | "granted" | "withdrawing" | "withdrawn" | "deletion_failed";

export const VAULT_TTL_OPTIONS_MS = {
  "15m": 15 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
} as const;

export type VaultTtlOption = keyof typeof VAULT_TTL_OPTIONS_MS;

/** Computes lowercase 64-char hex SHA-256 of the exact localized consent text shown to the user. */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}
