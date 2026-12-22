/**
 * Client-side E2E encryption core for v1.1 cloud backups (Web Crypto API only).
 *
 * Implements docs/security/V1_1_CLOUD_E2E_SPEC.md §1:
 * - Random 256-bit DEK (AES-256-GCM, 12B random IV per push, AAD bound to user_id/vault_id/v/rev).
 * - KEK derived from passphrase (>=12 chars, NFKC, != email) via PBKDF2-HMAC-SHA256 (>=600,000 iter, 32B salt).
 * - Independent 256-bit Recovery Key (Base32 + 16-bit SHA-256 checksum) -> HKDF-SHA256 -> wrappedDekRecovery.
 * - Typed errors never include passphrase, recovery key, DEK, IV, ciphertext, or AppData.
 */

export const ENVELOPE_VERSION = 1 as const;
export const ENVELOPE_ALG = "AES-256-GCM" as const;
export const KDF_ALG = "PBKDF2-HMAC-SHA256" as const;
export const RECOVERY_KDF_ALG = "HKDF-SHA256" as const;

export const MIN_PASSPHRASE_LENGTH = 12;
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const MIN_PBKDF2_ITERATIONS = 600_000;
export const IV_BYTES = 12;
export const SALT_BYTES = 32;
export const MIN_SALT_BYTES = 16;
export const MAX_SALT_BYTES = 32;
export const DEK_BYTES = 32;
export const GCM_TAG_BYTES = 16;
export const RECOVERY_KEY_BYTES = 32;
export const RECOVERY_CHECKSUM_BYTES = 2;

const RECOVERY_HKDF_INFO = "mjt-recovery-wrap-v1";
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const RECOVERY_GROUP_SIZE = 5;

const FORBIDDEN_PLAINTEXT_KEYS = [
  "shifts",
  "jobs",
  "customers",
  "projects",
  "payments",
  "goals",
  "orders",
  "settings",
  "timer",
] as const;

/* ---------- Typed Errors (zero secret leakage) ---------- */

export class VaultLockedError extends Error {
  constructor(message = "Cloud vault is locked") {
    super(message);
    this.name = "VaultLockedError";
  }
}

export class InvalidPassphraseError extends Error {
  constructor(message = "Invalid encryption passphrase") {
    super(message);
    this.name = "InvalidPassphraseError";
  }
}

export class InvalidRecoveryKeyError extends Error {
  constructor(message = "Invalid recovery key") {
    super(message);
    this.name = "InvalidRecoveryKeyError";
  }
}

export class EnvelopeCorruptError extends Error {
  constructor(message = "Encrypted backup envelope is invalid or corrupted") {
    super(message);
    this.name = "EnvelopeCorruptError";
  }
}

export class RollbackDetectedError extends Error {
  constructor(message = "Cloud backup revision rollback or vault mismatch detected") {
    super(message);
    this.name = "RollbackDetectedError";
  }
}

/* ---------- Envelope Types ---------- */

export interface EnvelopeKdfParams {
  alg: typeof KDF_ALG;
  iter: number;
  salt: string;
}

export interface WrappedDekBlock {
  alg: typeof ENVELOPE_ALG;
  iv: string;
  ct: string;
}

export interface WrappedDekRecoveryBlock {
  alg: typeof ENVELOPE_ALG;
  kdf: typeof RECOVERY_KDF_ALG;
  salt: string;
  iv: string;
  ct: string;
}

export interface VaultKeyMetadata {
  kdf: EnvelopeKdfParams;
  wrappedDek: WrappedDekBlock;
  wrappedDekRecovery: WrappedDekRecoveryBlock;
}

export interface EncryptedEnvelopeV1 extends VaultKeyMetadata {
  v: typeof ENVELOPE_VERSION;
  alg: typeof ENVELOPE_ALG;
  vault_id: string;
  rev: number;
  consent_epoch: number;
  iv: string;
  ct: string;
}

/* ---------- Test-Only KDF Iterations Override ---------- */

let testKdfIterationsOverride: number | null = null;

function isTestRuntime(): boolean {
  const mode = (import.meta as { env?: { MODE?: string; VITEST?: unknown } }).env;
  return Boolean(mode?.MODE === "test" || mode?.VITEST);
}

/**
 * Test-only override to speed up unit tests without relaxing production defaults.
 * Throws if invoked outside Vitest / test mode.
 */
export function setKdfIterationsForTest(iterations: number | null): void {
  if (!isTestRuntime()) {
    throw new Error("KDF iteration override is only allowed in test mode");
  }
  if (iterations !== null && (!Number.isSafeInteger(iterations) || iterations < 1)) {
    throw new Error("Invalid test KDF iteration count");
  }
  testKdfIterationsOverride = iterations;
}

function activeDefaultIterations(): number {
  return testKdfIterationsOverride ?? DEFAULT_PBKDF2_ITERATIONS;
}

function activeMinIterations(): number {
  return testKdfIterationsOverride ?? MIN_PBKDF2_ITERATIONS;
}

/* ---------- Web Crypto & Encoding Helpers ---------- */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

function getWebCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle || typeof c.getRandomValues !== "function") {
    throw new EnvelopeCorruptError("Web Crypto API is unavailable");
  }
  return c;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(length));
  getWebCrypto().getRandomValues(out);
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> | null {
  if (typeof value !== "string" || value.length === 0) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) return null;
  try {
    const binary = atob(value);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32Decode(input: string): Uint8Array<ArrayBuffer> | null {
  // Transcription guard: 0/1/8 are not in the Base32 alphabet, so mapping
  // them to look-alikes O/I/B can never alias a different valid key; the
  // SHA-256 checksum still protects against real typos.
  const cleaned = input
    .replace(/[\s-]+/g, "")
    .toUpperCase()
    .replace(/0/g, "O")
    .replace(/1/g, "I")
    .replace(/8/g, "B");
  if (cleaned.length === 0) return null;
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]!);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  // Reject non-zero trailing padding bits
  if (bits > 0 && (value & ((1 << bits) - 1)) !== 0) return null;
  const buf = new Uint8Array(new ArrayBuffer(out.length));
  buf.set(out);
  return buf;
}

function groupString(value: string, size: number): string {
  const parts: string[] = [];
  for (let i = 0; i < value.length; i += size) {
    parts.push(value.slice(i, i + size));
  }
  return parts.join("-");
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/* ---------- AAD & Input Validation ---------- */

export function buildPayloadAad(
  userId: string,
  vaultId: string,
  rev: number,
): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(
    `mjt-backup-v1|user_id=${userId}|vault_id=${vaultId}|v=${ENVELOPE_VERSION}|rev=${rev}`,
  );
  return new Uint8Array(toArrayBuffer(encoded));
}

function buildWrapAad(
  userId: string,
  vaultId: string,
  slot: "passphrase" | "recovery",
): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(
    `mjt-wrap-v1|user_id=${userId}|vault_id=${vaultId}|slot=${slot}`,
  );
  return new Uint8Array(toArrayBuffer(encoded));
}

function normalizeAndValidatePassphrase(passphrase: string, accountEmail?: string): string {
  if (typeof passphrase !== "string") {
    throw new InvalidPassphraseError();
  }
  const normalized = passphrase.normalize("NFKC");
  if ([...normalized].length < MIN_PASSPHRASE_LENGTH) {
    throw new InvalidPassphraseError("Passphrase must be at least 12 characters long");
  }
  if (accountEmail && accountEmail.trim().length > 0) {
    if (normalized.trim().toLowerCase() === accountEmail.trim().toLowerCase()) {
      throw new InvalidPassphraseError("Passphrase must not match the account email");
    }
  }
  return normalized;
}

function assertNonEmptyId(value: string, label: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new EnvelopeCorruptError(`Missing ${label}`);
  }
}

/* ---------- Recovery Key Generation & Verification ---------- */

async function formatRecoveryKey(rawKey: Uint8Array): Promise<string> {
  const subtle = getWebCrypto().subtle;
  const hash = new Uint8Array(await subtle.digest("SHA-256", toArrayBuffer(rawKey)));
  const combined = new Uint8Array(new ArrayBuffer(RECOVERY_KEY_BYTES + RECOVERY_CHECKSUM_BYTES));
  combined.set(rawKey, 0);
  combined.set(hash.subarray(0, RECOVERY_CHECKSUM_BYTES), RECOVERY_KEY_BYTES);
  const encoded = base32Encode(combined);
  combined.fill(0);
  hash.fill(0);
  return groupString(encoded, RECOVERY_GROUP_SIZE);
}

async function parseAndVerifyRecoveryKey(recoveryKey: string): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof recoveryKey !== "string") {
    throw new InvalidRecoveryKeyError();
  }
  const decoded = base32Decode(recoveryKey);
  if (!decoded || decoded.length !== RECOVERY_KEY_BYTES + RECOVERY_CHECKSUM_BYTES) {
    decoded?.fill(0);
    throw new InvalidRecoveryKeyError("Recovery key format is invalid");
  }
  const rawKey = new Uint8Array(new ArrayBuffer(RECOVERY_KEY_BYTES));
  rawKey.set(decoded.subarray(0, RECOVERY_KEY_BYTES));
  const expectedChecksum = decoded.subarray(RECOVERY_KEY_BYTES);
  const hash = new Uint8Array(await getWebCrypto().subtle.digest("SHA-256", toArrayBuffer(rawKey)));
  const actualChecksum = hash.subarray(0, RECOVERY_CHECKSUM_BYTES);
  const ok = constantTimeEqual(expectedChecksum, actualChecksum);
  decoded.fill(0);
  hash.fill(0);
  if (!ok) {
    rawKey.fill(0);
    throw new InvalidRecoveryKeyError("Recovery key checksum mismatch");
  }
  return rawKey;
}

/* ---------- Key Derivation & Wrapping ---------- */

async function derivePassphraseKek(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: "encrypt" | "decrypt",
): Promise<CryptoKey> {
  const subtle = getWebCrypto().subtle;
  const passBytes = textEncoder.encode(passphrase.normalize("NFKC"));
  try {
    const baseKey = await subtle.importKey("raw", toArrayBuffer(passBytes), "PBKDF2", false, [
      "deriveKey",
    ]);
    return await subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      [usage],
    );
  } finally {
    passBytes.fill(0);
  }
}

async function deriveRecoveryKek(
  rawRecoveryKey: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  usage: "encrypt" | "decrypt",
): Promise<CryptoKey> {
  const subtle = getWebCrypto().subtle;
  const baseKey = await subtle.importKey("raw", toArrayBuffer(rawRecoveryKey), "HKDF", false, [
    "deriveKey",
  ]);
  return await subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: toArrayBuffer(textEncoder.encode(RECOVERY_HKDF_INFO)),
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

async function wrapRawDek(
  rawDek: Uint8Array<ArrayBuffer>,
  kek: CryptoKey,
  aad: Uint8Array<ArrayBuffer>,
): Promise<WrappedDekBlock> {
  const iv = randomBytes(IV_BYTES);
  const ctBuf = await getWebCrypto().subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    kek,
    toArrayBuffer(rawDek),
  );
  return {
    alg: ENVELOPE_ALG,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ctBuf)),
  };
}

async function unwrapRawDek(
  wrapped: { iv: string; ct: string },
  kek: CryptoKey,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = base64ToBytes(wrapped.iv);
  const ct = base64ToBytes(wrapped.ct);
  if (!iv || iv.length !== IV_BYTES || !ct || ct.length < DEK_BYTES + GCM_TAG_BYTES) {
    throw new EnvelopeCorruptError();
  }
  const plainBuf = await getWebCrypto().subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    kek,
    ct,
  );
  const rawDek = new Uint8Array(plainBuf);
  if (rawDek.length !== DEK_BYTES) {
    rawDek.fill(0);
    throw new EnvelopeCorruptError();
  }
  return rawDek;
}

async function importNonExtractableDek(rawDek: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return await getWebCrypto().subtle.importKey(
    "raw",
    toArrayBuffer(rawDek),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/* ---------- Envelope Validation ---------- */

export function isEncryptedEnvelopeV1(value: unknown): value is EncryptedEnvelopeV1 {
  if (!isPlainRecord(value)) return false;
  for (const forbidden of FORBIDDEN_PLAINTEXT_KEYS) {
    if (forbidden in value) return false;
  }
  if (value["v"] !== ENVELOPE_VERSION) return false;
  if (value["alg"] !== ENVELOPE_ALG) return false;
  if (typeof value["vault_id"] !== "string" || value["vault_id"].trim().length === 0) return false;
  if (typeof value["rev"] !== "number" || !Number.isSafeInteger(value["rev"]) || value["rev"] < 1) {
    return false;
  }
  if (
    typeof value["consent_epoch"] !== "number" ||
    !Number.isSafeInteger(value["consent_epoch"]) ||
    value["consent_epoch"] < 1
  ) {
    return false;
  }

  const iv = typeof value["iv"] === "string" ? base64ToBytes(value["iv"]) : null;
  const ct = typeof value["ct"] === "string" ? base64ToBytes(value["ct"]) : null;
  if (!iv || iv.length !== IV_BYTES || !ct || ct.length < GCM_TAG_BYTES) return false;

  const kdf = value["kdf"];
  if (!isPlainRecord(kdf)) return false;
  if (kdf["alg"] !== KDF_ALG) return false;
  if (
    typeof kdf["iter"] !== "number" ||
    !Number.isSafeInteger(kdf["iter"]) ||
    kdf["iter"] < activeMinIterations()
  ) {
    return false;
  }
  const kdfSalt = typeof kdf["salt"] === "string" ? base64ToBytes(kdf["salt"]) : null;
  if (!kdfSalt || kdfSalt.length < MIN_SALT_BYTES || kdfSalt.length > MAX_SALT_BYTES) return false;

  const wrappedDek = value["wrappedDek"];
  if (!isPlainRecord(wrappedDek)) return false;
  if (wrappedDek["alg"] !== ENVELOPE_ALG) return false;
  const wdIv = typeof wrappedDek["iv"] === "string" ? base64ToBytes(wrappedDek["iv"]) : null;
  const wdCt = typeof wrappedDek["ct"] === "string" ? base64ToBytes(wrappedDek["ct"]) : null;
  if (!wdIv || wdIv.length !== IV_BYTES || !wdCt || wdCt.length < DEK_BYTES + GCM_TAG_BYTES) {
    return false;
  }

  const wrappedRec = value["wrappedDekRecovery"];
  if (!isPlainRecord(wrappedRec)) return false;
  if (wrappedRec["alg"] !== ENVELOPE_ALG || wrappedRec["kdf"] !== RECOVERY_KDF_ALG) return false;
  const recSalt = typeof wrappedRec["salt"] === "string" ? base64ToBytes(wrappedRec["salt"]) : null;
  const recIv = typeof wrappedRec["iv"] === "string" ? base64ToBytes(wrappedRec["iv"]) : null;
  const recCt = typeof wrappedRec["ct"] === "string" ? base64ToBytes(wrappedRec["ct"]) : null;
  if (
    !recSalt ||
    recSalt.length < MIN_SALT_BYTES ||
    recSalt.length > MAX_SALT_BYTES ||
    !recIv ||
    recIv.length !== IV_BYTES ||
    !recCt ||
    recCt.length < DEK_BYTES + GCM_TAG_BYTES
  ) {
    return false;
  }

  return true;
}

/* ---------- Public Vault Operations ---------- */

export interface CreateVaultInput {
  userId: string;
  passphrase: string;
  accountEmail?: string | undefined;
}

export interface CreatedVault {
  vaultId: string;
  /** Non-extractable AES-256-GCM DEK ready for encryptPayload / decryptPayload / keyStore. */
  dek: CryptoKey;
  /** Base32 recovery key with 16-bit SHA-256 checksum; display once to the user, never persist. */
  recoveryKey: string;
  metadata: VaultKeyMetadata;
}

export async function createVault(input: CreateVaultInput): Promise<CreatedVault> {
  assertNonEmptyId(input.userId, "userId");
  const passphrase = normalizeAndValidatePassphrase(input.passphrase, input.accountEmail);
  const webCrypto = getWebCrypto();
  const vaultId = webCrypto.randomUUID();

  const rawDek = randomBytes(DEK_BYTES);
  const rawRecoveryKey = randomBytes(RECOVERY_KEY_BYTES);

  try {
    const kdfSalt = randomBytes(SALT_BYTES);
    const iter = activeDefaultIterations();
    const passphraseKek = await derivePassphraseKek(passphrase, kdfSalt, iter, "encrypt");
    const wrappedDek = await wrapRawDek(
      rawDek,
      passphraseKek,
      buildWrapAad(input.userId, vaultId, "passphrase"),
    );

    const recoverySalt = randomBytes(SALT_BYTES);
    const recoveryKek = await deriveRecoveryKek(rawRecoveryKey, recoverySalt, "encrypt");
    const wrappedRecCore = await wrapRawDek(
      rawDek,
      recoveryKek,
      buildWrapAad(input.userId, vaultId, "recovery"),
    );

    const recoveryKey = await formatRecoveryKey(rawRecoveryKey);
    const dek = await importNonExtractableDek(rawDek);

    return {
      vaultId,
      dek,
      recoveryKey,
      metadata: {
        kdf: {
          alg: KDF_ALG,
          iter,
          salt: bytesToBase64(kdfSalt),
        },
        wrappedDek,
        wrappedDekRecovery: {
          alg: ENVELOPE_ALG,
          kdf: RECOVERY_KDF_ALG,
          salt: bytesToBase64(recoverySalt),
          iv: wrappedRecCore.iv,
          ct: wrappedRecCore.ct,
        },
      },
    };
  } finally {
    rawDek.fill(0);
    rawRecoveryKey.fill(0);
  }
}

export interface EncryptPayloadInput {
  dek: CryptoKey;
  userId: string;
  vaultId: string;
  rev: number;
  consentEpoch: number;
  metadata: VaultKeyMetadata;
  payload: unknown;
}

export async function encryptPayload(input: EncryptPayloadInput): Promise<EncryptedEnvelopeV1> {
  assertNonEmptyId(input.userId, "userId");
  assertNonEmptyId(input.vaultId, "vaultId");
  if (!Number.isSafeInteger(input.rev) || input.rev < 1) {
    throw new EnvelopeCorruptError("Invalid backup revision");
  }
  if (!Number.isSafeInteger(input.consentEpoch) || input.consentEpoch < 1) {
    throw new EnvelopeCorruptError("Invalid consent epoch");
  }
  if (!input.dek) {
    throw new VaultLockedError();
  }

  const plaintext = textEncoder.encode(JSON.stringify(input.payload));
  const iv = randomBytes(IV_BYTES);
  const aad = buildPayloadAad(input.userId, input.vaultId, input.rev);

  try {
    const ctBuf = await getWebCrypto().subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      input.dek,
      toArrayBuffer(plaintext),
    );
    return {
      v: ENVELOPE_VERSION,
      alg: ENVELOPE_ALG,
      vault_id: input.vaultId,
      rev: input.rev,
      consent_epoch: input.consentEpoch,
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(ctBuf)),
      kdf: { ...input.metadata.kdf },
      wrappedDek: { ...input.metadata.wrappedDek },
      wrappedDekRecovery: { ...input.metadata.wrappedDekRecovery },
    };
  } catch {
    throw new EnvelopeCorruptError("Failed to encrypt backup payload");
  } finally {
    plaintext.fill(0);
  }
}

export interface DecryptPayloadInput {
  dek: CryptoKey;
  userId: string;
  envelope: unknown;
  expectedVaultId?: string;
  minRev?: number;
}

export async function decryptPayload<T = unknown>(input: DecryptPayloadInput): Promise<T> {
  assertNonEmptyId(input.userId, "userId");
  if (!input.dek) {
    throw new VaultLockedError();
  }
  if (!isEncryptedEnvelopeV1(input.envelope)) {
    throw new EnvelopeCorruptError();
  }
  const env = input.envelope;
  if (input.expectedVaultId !== undefined && env.vault_id !== input.expectedVaultId) {
    throw new RollbackDetectedError("Cloud vault identifier does not match local vault");
  }
  if (input.minRev !== undefined && env.rev < input.minRev) {
    throw new RollbackDetectedError("Cloud backup revision is older than last known revision");
  }

  const iv = base64ToBytes(env.iv);
  const ct = base64ToBytes(env.ct);
  if (!iv || !ct) {
    throw new EnvelopeCorruptError();
  }
  const aad = buildPayloadAad(input.userId, env.vault_id, env.rev);

  let plainBytes: Uint8Array | null = null;
  try {
    const plainBuf = await getWebCrypto().subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      input.dek,
      ct,
    );
    plainBytes = new Uint8Array(plainBuf);
    const jsonText = textDecoder.decode(plainBytes);
    return JSON.parse(jsonText) as T;
  } catch {
    throw new EnvelopeCorruptError("Failed to decrypt or authenticate backup envelope");
  } finally {
    plainBytes?.fill(0);
  }
}

async function unwrapRawDekWithPassphrase(
  envelope: EncryptedEnvelopeV1,
  userId: string,
  passphrase: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const salt = base64ToBytes(envelope.kdf.salt);
  if (!salt || salt.length < MIN_SALT_BYTES || salt.length > MAX_SALT_BYTES) {
    throw new EnvelopeCorruptError();
  }
  const kek = await derivePassphraseKek(passphrase, salt, envelope.kdf.iter, "decrypt");
  try {
    return await unwrapRawDek(
      envelope.wrappedDek,
      kek,
      buildWrapAad(userId, envelope.vault_id, "passphrase"),
    );
  } catch (err) {
    if (err instanceof EnvelopeCorruptError) throw err;
    throw new InvalidPassphraseError();
  }
}

async function unwrapRawDekWithRecoveryKey(
  envelope: EncryptedEnvelopeV1,
  userId: string,
  recoveryKey: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const rawRecoveryKey = await parseAndVerifyRecoveryKey(recoveryKey);
  try {
    const salt = base64ToBytes(envelope.wrappedDekRecovery.salt);
    if (!salt || salt.length < MIN_SALT_BYTES || salt.length > MAX_SALT_BYTES) {
      throw new EnvelopeCorruptError();
    }
    const kek = await deriveRecoveryKek(rawRecoveryKey, salt, "decrypt");
    try {
      return await unwrapRawDek(
        envelope.wrappedDekRecovery,
        kek,
        buildWrapAad(userId, envelope.vault_id, "recovery"),
      );
    } catch (err) {
      if (err instanceof EnvelopeCorruptError) throw err;
      throw new InvalidRecoveryKeyError();
    }
  } finally {
    rawRecoveryKey.fill(0);
  }
}

export async function unwrapWithPassphrase(input: {
  envelope: unknown;
  userId: string;
  passphrase: string;
}): Promise<CryptoKey> {
  assertNonEmptyId(input.userId, "userId");
  if (!isEncryptedEnvelopeV1(input.envelope)) {
    throw new EnvelopeCorruptError();
  }
  if (typeof input.passphrase !== "string" || input.passphrase.length === 0) {
    throw new InvalidPassphraseError();
  }
  const rawDek = await unwrapRawDekWithPassphrase(input.envelope, input.userId, input.passphrase);
  try {
    return await importNonExtractableDek(rawDek);
  } finally {
    rawDek.fill(0);
  }
}

export async function unwrapWithRecoveryKey(input: {
  envelope: unknown;
  userId: string;
  recoveryKey: string;
}): Promise<CryptoKey> {
  assertNonEmptyId(input.userId, "userId");
  if (!isEncryptedEnvelopeV1(input.envelope)) {
    throw new EnvelopeCorruptError();
  }
  const rawDek = await unwrapRawDekWithRecoveryKey(input.envelope, input.userId, input.recoveryKey);
  try {
    return await importNonExtractableDek(rawDek);
  } finally {
    rawDek.fill(0);
  }
}

export type RewrapWithNewPassphraseInput = {
  envelope: unknown;
  userId: string;
  newPassphrase: string;
  accountEmail?: string | undefined;
} & (
  | { currentPassphrase: string; recoveryKey?: never }
  | { recoveryKey: string; currentPassphrase?: never }
);

/**
 * Re-wraps the existing DEK under a new passphrase (fresh salt & IV) without
 * re-encrypting the backup payload `ct` or changing `vault_id` / `wrappedDekRecovery`.
 */
export async function rewrapWithNewPassphrase(
  input: RewrapWithNewPassphraseInput,
): Promise<{ envelope: EncryptedEnvelopeV1; dek: CryptoKey }> {
  assertNonEmptyId(input.userId, "userId");
  if (!isEncryptedEnvelopeV1(input.envelope)) {
    throw new EnvelopeCorruptError();
  }
  const newPassphrase = normalizeAndValidatePassphrase(input.newPassphrase, input.accountEmail);

  const rawDek =
    typeof input.recoveryKey === "string"
      ? await unwrapRawDekWithRecoveryKey(input.envelope, input.userId, input.recoveryKey)
      : await unwrapRawDekWithPassphrase(
          input.envelope,
          input.userId,
          input.currentPassphrase ?? "",
        );

  try {
    const newSalt = randomBytes(SALT_BYTES);
    const iter = activeDefaultIterations();
    const newKek = await derivePassphraseKek(newPassphrase, newSalt, iter, "encrypt");
    const newWrappedDek = await wrapRawDek(
      rawDek,
      newKek,
      buildWrapAad(input.userId, input.envelope.vault_id, "passphrase"),
    );
    const dek = await importNonExtractableDek(rawDek);

    return {
      dek,
      envelope: {
        ...input.envelope,
        kdf: {
          alg: KDF_ALG,
          iter,
          salt: bytesToBase64(newSalt),
        },
        wrappedDek: newWrappedDek,
        wrappedDekRecovery: { ...input.envelope.wrappedDekRecovery },
      },
    };
  } finally {
    rawDek.fill(0);
  }
}
