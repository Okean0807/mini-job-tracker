/**
 * Cloud sync for MiniJob Companion.
 *
 * ## SYNC_SEMANTICS
 *
 * Decisions use a shared `lastSyncedAt` baseline. **Work** changes (shifts/jobs
 * fingerprint) are tracked separately from any store write (`localChangedAt`,
 * including settings). Conflict ONLY when local WORK and cloud both changed
 * after the baseline — settings-only must not create a false work conflict.
 *
 * | Situation | Result |
 * |---|---|
 * | FIRST_SYNC / NEW_DEVICE / EMPTY_DEVICE (no shifts, no jobs) + cloud | **restore** |
 * | Never synced + has jobs (no shifts) + remote | **conflict** (jobs-only survival; not during onboarding / wizard-pending-first-sync) |
 * | Onboarding incomplete or wizardPendingFirstSync + jobs + remote | **restore** (wizard jobs are not competing) |
 * | DEVICE_CHANGED only (cloud unchanged since baseline) | **push** |
 * | CLOUD_CHANGED only (local work unchanged since baseline) | **restore** |
 * | BOTH work+cloud changed after shared lastSyncedAt | **conflict** |
 * | Settings-only local change + cloud unchanged | **push** (not conflict) |
 * | Settings-only local change + cloud new, work unchanged | **restore** |
 * | Never synced + has shifts/jobs + remote, work fingerprint equal (after normalize) | **synced** (re-establish baseline; no UI) |
 * | Baseline set + both sides "new" but work fingerprint equal (after normalize) | **synced** (stale marks; quiet re-baseline) |
 * | Work fingerprint differs | **conflict** (data-safe; user chooses) |
 * | Settings-only without jobs/shifts before first sync | → restore |
 *
 * Labels from `classifySyncSituation`: NO_CHANGE | PUSH | RESTORE | CONFLICT | FIRST_SYNC_RESTORE
 */
import { useSyncExternalStore } from "react";

import { currentLang, t, type Lang } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";

import { markBackup } from "./notify";
import {
  CloudVaultExistsError,
  CloudVaultMissingError,
  SessionExpiredError,
  type CloudVaultPresence,
} from "./vault-state";

import { CLOUD_CONSENT_POLICY_VERSION, sha256Hex, type CloudConsentStatus } from "./crypto/consent";
import {
  createVault,
  decryptPayload,
  encryptPayload,
  EnvelopeCorruptError,
  isEncryptedEnvelopeV1,
  rewrapWithNewPassphrase,
  RollbackDetectedError,
  unwrapWithPassphrase,
  unwrapWithRecoveryKey,
  VaultLockedError,
  type EncryptedEnvelopeV1,
  type VaultKeyMetadata,
} from "./crypto/envelope";
import { clearAllKeys, getKey, putKey, type KeyStoreDeps } from "./crypto/key-store";
import {
  deleteAllSnapshots,
  failSnapshotList,
  fetchLatestSnapshotAt,
  fetchSnapshotEnvelope,
  fetchSnapshotList,
  insertSnapshot,
  isAutoSnapshotDue,
  resetSnapshotList,
  summarizeSnapshot,
  verifyNoSnapshots,
  type BackupSnapshotMeta,
  type CreateSnapshotOptions,
  type SnapshotSummary,
} from "./cloud-snapshots";
import { mergeDeviceAuthFromLocal, stripDeviceAuthForCloud } from "./device-auth";
import { isValidPayload } from "./payload";
import {
  casWrite,
  nextToken,
  resolvePendingWrite,
  type BackupsTable,
  type PendingWrite,
} from "./cloud-cas";
import { mergeSickConfirmationsForRestore } from "./sick-confirmation";
import {
  activateScope,
  getActiveScope,
  getActiveScopeOwner,
  getData,
  normalize,
  onDataChange,
  readStoredData,
  replaceAll,
  seedDeviceLock,
  updateSettings,
  clearLocalScopes,
} from "./store";
import { clearOnboardingDraft, handoffOnboardingDraft } from "./onboarding-draft";
import {
  DEMO_SCOPE,
  GUEST_SCOPE,
  LEGACY_KEYS,
  clearOAuthPending,
  readOAuthPending,
  scopedKey,
  userScope,
  type StorageScope,
} from "./storage-scope";
import { flagDemoImportOffer } from "./import-offers";
import { isWizardComplete } from "./wizard-flow";
import type { AppData } from "./types";

export { isValidPayload };

/**
 * Defense in depth: a real account scope must never carry the Testmodus flag.
 * Runs AFTER the store switched to the account namespace, so it only touches
 * the account's own data – the Testmodus namespace (`demo`) keeps its flag and
 * data untouched (no carry-over of onboarded/wizardCompletedAt, no auto-import).
 */
function exitLocalDemoMode(): void {
  try {
    if (getActiveScope().kind === "user" && getData().settings.localDemoMode === true) {
      updateSettings({ localDemoMode: false });
    }
  } catch {
    /* store may be mid-init */
  }
}

/* ---------- Sync-Metadaten (pro Gerät, lokal) ---------- */

/**
 * Basis-Schlüssel; Metadaten liegen pro Scope (`<base>:u:<userId>` …), genau wie
 * die Daten selbst. Der globale Legacy-Schlüssel wird nicht mehr verwendet.
 */
export const META_KEY_BASE = "minijob-sync-meta-v1";

function metaKeyFor(scope: StorageScope): string {
  return scopedKey(META_KEY_BASE, scope);
}

/** Schlüssel, zu dem das In-Memory-`meta` gehört (folgt dem Store-Scope). */
let metaKey: string = metaKeyFor(GUEST_SCOPE);

/** Max wait for a single cloud fetch/push before surfacing error/offline (not stuck syncing). */
export const SYNC_TIMEOUT_MS = 15_000;

export type SyncMeta = {
  /** Konto, zu dem diese Metadaten gehören (Gerät kann mehrfach genutzt werden). */
  userId: string | null;
  /** Zeitpunkt der letzten lokalen Datenänderung (ms) — any store write incl. settings. */
  localChangedAt: number | null;
  /**
   * Zeitpunkt der letzten lokalen *Arbeits*-Änderung (Schichten/Jobs-Fingerprint).
   * Settings-only writes bump `localChangedAt` but not this mark.
   */
  localWorkChangedAt?: number | null;
  /** Last observed fingerprint of shifts+jobs (local-only). */
  localWorkFingerprint?: string | null;
  /** Zeitpunkt des letzten erfolgreichen Abgleichs mit der Cloud (ms). */
  lastSyncedAt: number | null;
  /** `updated_at` des zuletzt gesehenen Cloud-Standes (ms). */
  remoteSeenAt: number | null;
  /**
   * Wizard just finished (or still incomplete): first sync must restore cloud
   * instead of treating the wizard-created job as a competing jobs-only version.
   * Cleared after a successful first sync. Local-only — not part of cloud payload.
   */
  wizardPendingFirstSync?: boolean;
  /** v1.1 E2E: active vault identifier bound to this account scope. */
  vaultId?: string | null;
  /** v1.1 E2E: highest verified backup revision seen/written for anti-rollback. */
  lastKnownRev?: number | null;
  /** v1.1 Art. 9 DSGVO: server-assigned consent epoch for offline-device write blocking. */
  consentEpoch?: number | null;
  /** v1.1 Art. 9 DSGVO: local mirror of consent state machine. */
  consentStatus?: CloudConsentStatus | undefined;
  /** v1.2: newest known cloud snapshot (ms) – spares a server query per auto backup. */
  lastSnapshotAt?: number | null;
};

const EMPTY_META: SyncMeta = {
  userId: null,
  localChangedAt: null,
  localWorkChangedAt: null,
  localWorkFingerprint: null,
  lastSyncedAt: null,
  remoteSeenAt: null,
  wizardPendingFirstSync: false,
  vaultId: null,
  lastKnownRev: null,
  consentEpoch: null,
  consentStatus: undefined,
};

/**
 * Metadaten für das jetzt angemeldete Konto.
 *
 * Gehören die gespeicherten Stände zu einem *anderen* Konto (a→b), dürfen sie
 * nicht weiterverwendet werden: sonst gilt fremdes `lastSyncedAt` und der
 * Abgleich könnte den Cloud-Stand des neuen Kontos still überschreiben.
 *
 * Erste Bindung `userId: null → id` behält `lastSyncedAt` / `remoteSeenAt`
 * (kein Fake-Erstsync): sonst entstehen Dauer-Konflikte nach Settings-Änderungen.
 *
 * `hasLocalWorkData = false` bedeutet: das Gerät hat keine Schichten zu verlieren
 * (frische Installation, Erstlogin, Jobs/Einstellungen allein). Dann darf keine
 * Änderungsmarke erfunden werden – sonst meldet der Abgleich einen Konflikt,
 * statt die vorhandene Cloud-Sicherung einfach wiederherzustellen.
 */
export function metaForUser(
  current: SyncMeta,
  userId: string | null,
  hasLocalWorkData = true,
): SyncMeta {
  if (current.userId === userId) return current;

  const localChangedAt = hasLocalWorkData
    ? (current.localChangedAt ?? Date.now())
    : current.localChangedAt;

  // First bind (null → userId): keep sync baseline; do NOT promote settings-only
  // localChangedAt into localWorkChangedAt (that caused false conflicts).
  if (current.userId == null && userId != null) {
    return {
      ...current,
      userId,
      localChangedAt,
      localWorkChangedAt: current.localWorkChangedAt ?? null,
      wizardPendingFirstSync: Boolean(current.wizardPendingFirstSync),
    };
  }

  // Real account switch (a→b) or leaving an account: drop foreign baseline.
  // Invent a work mark when shifts exist so we conflict instead of silent overwrite.
  return {
    userId,
    localChangedAt,
    localWorkChangedAt: hasLocalWorkData
      ? (current.localWorkChangedAt ?? Date.now())
      : (current.localWorkChangedAt ?? null),
    localWorkFingerprint: current.localWorkFingerprint ?? null,
    lastSyncedAt: null,
    remoteSeenAt: null,
    // Keep wizard flag across account bind so finish→sign-in race still restores.
    wizardPendingFirstSync: Boolean(current.wizardPendingFirstSync),
  };
}

let meta: SyncMeta = EMPTY_META;

function loadMeta(): SyncMeta {
  if (typeof window === "undefined") return EMPTY_META;
  try {
    const raw = window.localStorage.getItem(metaKey);
    if (!raw) return EMPTY_META;
    return { ...EMPTY_META, ...(JSON.parse(raw) as Partial<SyncMeta>) };
  } catch {
    return EMPTY_META;
  }
}

function saveMeta(patch: Partial<SyncMeta>) {
  meta = { ...meta, ...patch };
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(metaKey, JSON.stringify(meta));
  } catch {
    /* Speicher blockiert – Sync funktioniert dann nur ohne Verlaufswissen */
  }
}

/** Mark that the onboarding wizard just created a job — first sync should restore cloud. */
export function markWizardPendingFirstSync(): void {
  saveMeta({ wizardPendingFirstSync: true });
}

/** Clear after a successful first sync (push or restore). */
export function clearWizardPendingFirstSync(): void {
  if (!meta.wizardPendingFirstSync) return;
  saveMeta({ wizardPendingFirstSync: false });
}

/* ---------- Konfliktentscheidung (rein, testbar) ---------- */

export type SyncDecision = "push" | "restore" | "conflict" | "none";

/** Human-readable situation labels for tests/docs (see SYNC_SEMANTICS above). */
export type SyncSituation = "NO_CHANGE" | "PUSH" | "RESTORE" | "CONFLICT" | "FIRST_SYNC_RESTORE";

export type SyncDecisionInput = {
  /**
   * Local *work* data = shifts only.
   * Settings alone before first sync are not a competing work version.
   */
  hasLocalWorkData: boolean;
  /**
   * Local jobs exist (even without shifts). On first sync with remote,
   * jobs-only devices conflict so the user can keep local vs cloud.
   */
  hasLocalJobs?: boolean;
  /**
   * When true, ignore hasLocalJobs on first sync (onboarding / wizard pending).
   * Outside onboarding keep false so leftover jobs still conflict (#78).
   */
  ignoreLocalJobsOnFirstSync?: boolean;
  /** Existiert überhaupt ein Cloud-Stand? */
  hasRemote: boolean;
  localChangedAt: number | null;
  /** When shifts/jobs fingerprint last changed (settings-only must not set this). */
  localWorkChangedAt?: number | null;
  lastSyncedAt: number | null;
  remoteUpdatedAt: number | null;
};

/**
 * Konfliktauflösung über Zeitstempel statt der alten Heuristik „leer → laden".
 *
 * - Kein Cloud-Stand → hochladen (sofern lokale Arbeit/Änderungen existieren).
 * - FIRST_SYNC / NEW_DEVICE / EMPTY_DEVICE (keine Schichten, keine Jobs) + Cloud → restore
 *   (Einstellungen allein zählen nicht als lokale Arbeitsversion).
 * - Nie synchronisiert, Jobs ohne Schichten + Cloud → conflict (jobs-only survival),
 *   außer ignoreLocalJobsOnFirstSync (Onboarding / Wizard pending).
 * - Nie synchronisiert, aber lokale Schichten + Cloud → conflict (datensicher).
 * - Cloud unverändert seit letztem Abgleich → lokale Änderungen hochladen.
 * - Cloud neuer UND lokale *Arbeit* seither geändert → Konflikt.
 * - Cloud neuer, lokal nur Settings (kein Work-Bump) → restore.
 */
export function decideSync(input: SyncDecisionInput): SyncDecision {
  const { hasLocalWorkData, hasRemote, localChangedAt, lastSyncedAt, remoteUpdatedAt } = input;
  const hasLocalJobs = Boolean(input.hasLocalJobs);

  const remoteAt = remoteUpdatedAt ?? 0;
  const syncedAt = lastSyncedAt ?? 0;
  const remoteIsNew = remoteAt > syncedAt;
  const localIsNew = (localChangedAt ?? 0) > syncedAt;
  const localWorkIsNew = (input.localWorkChangedAt ?? 0) > syncedAt;

  if (!hasRemote) return hasLocalWorkData || localIsNew ? "push" : "none";

  // FIRST_SYNC: never synced, no shifts, cloud exists.
  // Jobs-only → conflict (user chooses keep local vs cloud), unless onboarding ignores
  // wizard-created jobs. Settings-only → restore.
  if (lastSyncedAt == null && !hasLocalWorkData && hasRemote) {
    if (hasLocalJobs && !input.ignoreLocalJobsOnFirstSync) return "conflict";
    return "restore";
  }

  // Leeres Gerät nach bekanntem Baseline: Cloud laden – außer der leere Stand
  // ist selbst eine bewusste lokale Änderung (z. B. alles gelöscht).
  if (!hasLocalWorkData && !localIsNew) return "restore";
  if (!hasLocalWorkData) return remoteIsNew ? "conflict" : "push";

  // Has shifts, never-synced + remote: conflict when local claims a change mark
  // (legacy localChangedAt or work). No marks → restore (empty change history).
  if (lastSyncedAt == null && hasRemote) {
    if (localWorkIsNew || localIsNew) return "conflict";
    return "restore";
  }

  // Work conflict only when BOTH cloud and local *work* changed after baseline.
  // Settings-only (localIsNew, !localWorkIsNew) + remoteIsNew → restore.
  if (remoteIsNew && localWorkIsNew) return "conflict";
  if (remoteIsNew) return "restore";
  if (localIsNew) return "push";
  return "none";
}

/** Diagnostics for tests/DEV — decision plus computed flags (no secrets). */
export function explainSyncDecision(input: SyncDecisionInput): {
  decision: SyncDecision;
  remoteIsNew: boolean;
  localIsNew: boolean;
  localWorkIsNew: boolean;
  syncedAt: number;
  remoteAt: number;
  hasLocalWorkData: boolean;
  hasRemote: boolean;
  hasLocalJobs: boolean;
  ignoreLocalJobsOnFirstSync: boolean;
} {
  const remoteAt = input.remoteUpdatedAt ?? 0;
  const syncedAt = input.lastSyncedAt ?? 0;
  return {
    decision: decideSync(input),
    remoteIsNew: remoteAt > syncedAt,
    localIsNew: (input.localChangedAt ?? 0) > syncedAt,
    localWorkIsNew: (input.localWorkChangedAt ?? 0) > syncedAt,
    syncedAt,
    remoteAt,
    hasLocalWorkData: input.hasLocalWorkData,
    hasRemote: input.hasRemote,
    hasLocalJobs: Boolean(input.hasLocalJobs),
    ignoreLocalJobsOnFirstSync: Boolean(input.ignoreLocalJobsOnFirstSync),
  };
}

/** Maps decideSync input to situation labels for tests and documentation. */
export function classifySyncSituation(input: SyncDecisionInput): SyncSituation {
  const decision = decideSync(input);
  if (
    decision === "restore" &&
    input.lastSyncedAt == null &&
    !input.hasLocalWorkData &&
    input.hasRemote
  ) {
    return "FIRST_SYNC_RESTORE";
  }
  switch (decision) {
    case "none":
      return "NO_CHANGE";
    case "push":
      return "PUSH";
    case "restore":
      return "RESTORE";
    case "conflict":
      return "CONFLICT";
  }
}

/* ---------- Sync-Status (für UI) ---------- */

export type SyncStatus =
  "idle" | "syncing" | "synced" | "offline" | "error" | "conflict" | "locked";

export type SyncState = {
  status: SyncStatus;
  /** Ausstehende Änderung, die noch nicht in der Cloud liegt. */
  pending: boolean;
  message: string | null;
  lastSyncedAt: number | null;
  signedIn: boolean;
  /** v1.1 Art. 9 DSGVO consent state. */
  consentStatus: CloudConsentStatus;
  /** v1.1 E2E: true when an unlocked non-extractable DEK is available in memory. */
  vaultUnlocked: boolean;
  /** v1.1 E2E: active or observed remote vault identifier (non-secret). */
  vaultId: string | null;
  /** v1.1 E2E: remote holds a legacy plaintext backup awaiting one-time E2E migration. */
  pendingPlaintextMigration: boolean;
  /** Zuletzt beobachteter Inhalt der Cloud-Zeile (entscheidet „Entsperren“ oder „Einrichten“). */
  cloudVault: CloudVaultPresence;
};

let state: SyncState = {
  status: "idle",
  pending: false,
  message: null,
  lastSyncedAt: null,
  signedIn: false,
  consentStatus: "not_asked",
  vaultUnlocked: false,
  vaultId: null,
  pendingPlaintextMigration: false,
  cloudVault: "unknown",
};

const listeners = new Set<() => void>();

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function getSyncState(): SyncState {
  return state;
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/* ---------- Cloud-Zugriff ---------- */

let userId: string | null = null;
let timeout: ReturnType<typeof setTimeout> | null = null;

/**
 * Owner guard (defense in depth): the locally loaded data belongs to the
 * signed-in account only if the store's namespace owner equals the session user.
 * Without that, nothing may be pushed, kept ("Lokal behalten") or restored.
 */
function ownsLoadedData(): boolean {
  return userId !== null && getActiveScopeOwner() === userId;
}

/**
 * Scope-Epoche: wird bei JEDEM Namensraum-Wechsel erhöht. Jeder await-Pfad, der
 * danach Meta/State schreibt, hält vorher {metaKey, Konto, Store-Besitzer,
 * Epoche} fest und schreibt nur, wenn sich nichts davon geändert hat.
 */
let scopeEpoch = 0;

type OwnerSnapshot = {
  key: string;
  owner: string | null;
  storeOwner: string | null;
  scope: number;
};

function snapshotOwner(): OwnerSnapshot {
  return { key: metaKey, owner: userId, storeOwner: getActiveScopeOwner(), scope: scopeEpoch };
}

function stillOwner(snap: OwnerSnapshot): boolean {
  return (
    snap.key === metaKey &&
    snap.owner === userId &&
    snap.storeOwner === getActiveScopeOwner() &&
    snap.scope === scopeEpoch &&
    ownsLoadedData()
  );
}

/** Konto/Scope hat während eines laufenden Cloud-Zugriffs gewechselt. */
export class StaleSyncError extends Error {
  constructor() {
    super(t("error.accountMismatch"));
    this.name = "StaleSyncError";
  }
}

/**
 * T-20: Das Konto existiert in der Cloud nicht mehr (FK 23503). Eigener Fehler mit eigener Meldung;
 * automatische Wiederholungen ruhen bis zum Konto-/Scope-Wechsel oder Neuladen (siehe `accountGoneScope`).
 */
export class AccountGoneError extends Error {
  constructor() {
    super(t("error.accountGone"));
    this.name = "AccountGoneError";
  }
}

/** Scope-Epoche, in der die Cloud „account-gone" meldete; null = kein Stopp. Nur im Speicher, nichts persistiert. */
let accountGoneScope: number | null = null;

/**
 * Phase 5.26 (R-4): Die Cloud-Sicherung hat sich seit der letzten Beobachtung geändert (oder eine solche Änderung ist seit
 * dem letzten Abgleich sichtbar). Es wurde NICHTS überschrieben; der Nutzer entscheidet im Konflikt.
 */
export class CasStaleError extends Error {
  constructor() {
    super(t("error.syncCloudChanged"));
    this.name = "CasStaleError";
  }
}

/** Angemeldete Konto-Id laut Sync-Schicht (null = abgemeldet). */
export function getCloudUserId(): string | null {
  return userId;
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function isSyncTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String((error as { name?: unknown }).name ?? "") : "";
  const message = "message" in error ? String((error as { message?: unknown }).message ?? "") : "";
  return name === "TimeoutError" || /sync timed out/i.test(message);
}

function errorMessage(error: unknown): string {
  if (isSyncTimeoutError(error)) return t("error.syncTimeout");
  if (error instanceof VaultLockedError) return t("cloud.vault.lockedError");
  if (error instanceof RollbackDetectedError) return t("cloud.vault.rollbackError");
  if (error instanceof Error && error.name === "EnvelopeCorruptError") {
    return t("cloud.vault.corruptError");
  }
  if (error instanceof Error && error.name === "InvalidPassphraseError") {
    return t("cloud.vault.invalidPassphrase");
  }
  if (error instanceof Error && error.name === "InvalidRecoveryKeyError") {
    return t("cloud.vault.invalidRecovery");
  }
  if (error instanceof Error && error.message) return error.message;
  return t("error.sync");
}

function payloadOf(data: AppData) {
  // Never upload plaintext PIN or platform-bound WebAuthn ids.
  return stripDeviceAuthForCloud(data);
}

/**
 * R6 (T-28): Ergebnis eines Schreibversuchs unklar (`ambiguous`, z. B. Antwort verloren). Nur im Speicher, gebunden an die
 * Scope-Epoche; wird beim nächsten Abgleich anhand des Cloud-Stands geklärt (`settlePendingWrite`), nie persistiert.
 */
let pendingWrite: { scope: number; write: PendingWrite } | null = null;

/** Inhalts-Fingerabdruck der vollen Nutzlast (nach JSON-Rundreise, Schlüsselreihenfolge egal). */
function payloadFingerprint(payload: unknown): string {
  return stableStringify(JSON.parse(JSON.stringify(payload)));
}

/**
 * Klärt einen offenen `PendingWrite` gegen den frisch gelesenen Cloud-Stand (aufgerufen von `fetchRemote`, also vor jedem
 * Abgleich und jeder Sicherung). Räumt ihn immer ab.
 * `adopt` (Token UND Inhalt stimmen): unsere Schreibung ist angekommen – Metadaten wie nach `written` setzen, damit der
 * Abgleich keinen Konflikt mit der eigenen Schreibung sieht; ist lokal seither nichts geändert, auch die Änderungsmarken löschen.
 * Alles andere (`not-landed`, `conflict`, unklar): nichts tun – der normale Pfad entscheidet.
 */
function settlePendingWrite(
  remote: { payload: AppData; updatedAt: number; token: string | null } | null,
): void {
  const pending = pendingWrite;
  pendingWrite = null;
  if (!pending || pending.scope !== scopeEpoch) return;
  const remoteInfo =
    remote && remote.token
      ? { token: remote.token, fingerprint: payloadFingerprint(remote.payload) }
      : null;
  if (remote && !remoteInfo) return; // Token nicht lesbar: unklar → bisheriges Verhalten
  if (resolvePendingWrite(pending.write, remoteInfo) !== "adopt" || !remote) return;
  const local = getData();
  const identical = payloadFingerprint(payloadOf(local)) === pending.write.fingerprint;
  saveMeta({
    lastSyncedAt: remote.updatedAt,
    remoteSeenAt: remote.updatedAt,
    ...(identical
      ? {
          localChangedAt: null,
          localWorkChangedAt: null,
          localWorkFingerprint: workFingerprint(local),
        }
      : {}),
    wizardPendingFirstSync: false,
  });
  if (identical) markBackup();
}

/**
 * Race a cloud I/O promise against SYNC_TIMEOUT_MS so a hung network never
 * leaves UI status stuck on "syncing".
 */
async function withSyncTimeout<T>(promise: Promise<T>, ms = SYNC_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new DOMException("Sync timed out", "TimeoutError"));
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Recursively stringify with sorted object keys so key-order differences in
 * cloud JSON do not look like different work.
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(obj[key])}`).join(",")}}`;
}

/**
 * Stable fingerprint of work (shifts + jobs). Settings are excluded.
 *
 * Both sides are run through `normalize` first so local defaults
 * (`kind`/`breakMinutes`, stripped job `rate:0`) match raw cloud JSON.
 * Arrays are sorted by id; object keys are sorted for stable stringify.
 */
export function workFingerprint(data: Pick<AppData, "shifts" | "jobs">): string {
  const { shifts, jobs } = normalize({
    shifts: data.shifts ?? [],
    jobs: data.jobs ?? [],
  });
  const byId = (a: { id: string }, b: { id: string }) => String(a.id).localeCompare(String(b.id));
  return stableStringify({
    shifts: [...shifts].sort(byId),
    jobs: [...jobs].sort(byId),
  });
}

/* ---------- v1.1 E2E Vault & Art. 9 DSGVO Consent (in-memory secrets only) ---------- */

export class ConsentRequiredError extends Error {
  constructor() {
    super(t("cloud.consent.required"));
    this.name = "ConsentRequiredError";
  }
}

export class ConsentRevokedError extends Error {
  constructor() {
    super(t("cloud.consent.revokedNotice"));
    this.name = "ConsentRevokedError";
  }
}

interface ActiveVaultSession {
  scope: number;
  userId: string;
  vaultId: string;
  dek: CryptoKey;
  metadata: VaultKeyMetadata;
}

/** In-memory only: never serialized to localStorage or sessionStorage. */
let activeVault: ActiveVaultSession | null = null;
/** Active AbortController for in-flight cloud requests; aborted on withdrawCloudConsent / scope change. */
let inFlightAbort: AbortController | null = null;

let keyStoreDepsForTest: KeyStoreDeps | undefined;
let cloudE2EOverrideForTest: boolean | null = null;

function isTestRuntime(): boolean {
  const mode = (import.meta as { env?: { MODE?: string; VITEST?: unknown } }).env;
  return Boolean(mode?.MODE === "test" || mode?.VITEST);
}

/** Test-only helper to inject deterministic IndexedDB / clock into keyStore. */
export function setKeyStoreDepsForTest(deps?: KeyStoreDeps): void {
  if (!isTestRuntime()) throw new Error("keyStore test override only allowed in test mode");
  keyStoreDepsForTest = deps;
}

/** Test-only helper to force E2E enforcement on/off in unit tests. Always true in production. */
export function setCloudE2EOverrideForTest(enabled: boolean | null): void {
  if (!isTestRuntime()) throw new Error("E2E test override only allowed in test mode");
  cloudE2EOverrideForTest = enabled;
}

/**
 * In production builds, E2E + Art. 9 consent is unconditionally enforced.
 * In Vitest, legacy plaintext sync unit tests mock supabase without `.rpc`; E2E activates
 * automatically whenever `.rpc` is present, consent/vault state is set, or override is true.
 */
function isE2EEnforced(): boolean {
  if (!isTestRuntime()) return true;
  if (cloudE2EOverrideForTest !== null) return cloudE2EOverrideForTest;
  const hasRpc = typeof (supabase as { rpc?: unknown }).rpc === "function";
  return hasRpc || meta.consentStatus !== undefined || activeVault !== null;
}

function effectiveConsentStatus(): CloudConsentStatus {
  return meta.consentStatus ?? "not_asked";
}

function clearVaultMemoryAndKeyStore(): void {
  activeVault = null;
  resetSnapshotList();
  setState({ vaultUnlocked: false, pendingPlaintextMigration: false, cloudVault: "unknown" });
  void clearAllKeys(keyStoreDepsForTest).catch(() => undefined);
}

function abortInFlightRequests(): void {
  if (inFlightAbort) {
    inFlightAbort.abort();
    inFlightAbort = null;
  }
}

function beginInFlightSignal(): AbortSignal {
  abortInFlightRequests();
  inFlightAbort = new AbortController();
  return inFlightAbort.signal;
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new StaleSyncError();
}

export function getCloudConsentStatus(): CloudConsentStatus {
  return effectiveConsentStatus();
}

export function declineCloudConsent(): void {
  updateSettings({ autoBackup: false });
  saveMeta({ consentStatus: "declined" });
  setState({ consentStatus: "declined", status: "idle", pending: false, message: null });
}

type RpcClient = {
  rpc: (
    fn: string,
    params?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

export async function grantCloudConsent(input: {
  policyText: string;
  locale?: Lang;
  policyVersion?: string;
}): Promise<{ consentEpoch: number }> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  const locale = input.locale ?? currentLang();
  const policyVersion = input.policyVersion ?? CLOUD_CONSENT_POLICY_VERSION;
  const policyTextSha256 = await sha256Hex(input.policyText);

  const client = supabase as unknown as RpcClient;
  if (typeof client.rpc !== "function") {
    throw new Error(t("error.sync"));
  }
  const { data, error } = await client.rpc("grant_cloud_consent", {
    p_policy_version: policyVersion,
    p_policy_text_sha256: policyTextSha256,
    p_locale: locale,
  });
  if (error) throw new Error(t("error.sync"));

  const row = Array.isArray(data)
    ? (data[0] as { consent_epoch?: unknown } | undefined)
    : (data as { consent_epoch?: unknown } | null);
  const epoch =
    typeof row?.consent_epoch === "number" &&
    Number.isSafeInteger(row.consent_epoch) &&
    row.consent_epoch >= 1
      ? row.consent_epoch
      : (meta.consentEpoch ?? 0) + 1;

  saveMeta({ consentStatus: "granted", consentEpoch: epoch });
  setState({ consentStatus: "granted", message: null });
  return { consentEpoch: epoch };
}

/**
 * Re-reads server consent state (e.g. after 42501 / forbidden from enforce_backups_consent()).
 * If consent was withdrawn or epoch advanced on another device, stops sync and wipes keyStore.
 */
export async function refreshRemoteConsentStatus(): Promise<CloudConsentStatus | null> {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from("user_cloud_consent" as "backups")
      .select("status, consent_epoch")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return null;
    const row = data as unknown as { status?: unknown; consent_epoch?: unknown } | null;
    const remoteStatus =
      row?.status === "granted" || row?.status === "withdrawn" ? row.status : null;
    const remoteEpoch = typeof row?.consent_epoch === "number" ? row.consent_epoch : null;

    const revokedOrStale =
      remoteStatus === "withdrawn" ||
      remoteStatus === null ||
      (remoteEpoch !== null && meta.consentEpoch != null && remoteEpoch !== meta.consentEpoch);

    if (revokedOrStale) {
      cancelPendingSync();
      pendingWrite = null;
      abortInFlightRequests();
      activeVault = null;
      resetSnapshotList();
      await clearAllKeys(keyStoreDepsForTest).catch(() => undefined);
      const nextStatus: CloudConsentStatus =
        remoteStatus === "withdrawn" ? "withdrawn" : "not_asked";
      saveMeta({
        consentStatus: nextStatus,
        consentEpoch: remoteEpoch ?? meta.consentEpoch ?? null,
        vaultId: null,
        lastKnownRev: null,
        lastSnapshotAt: null,
        lastSyncedAt: null,
        remoteSeenAt: null,
      });
      setState({
        status: "idle",
        pending: false,
        message: null,
        lastSyncedAt: null,
        consentStatus: nextStatus,
        vaultUnlocked: false,
        vaultId: null,
        pendingPlaintextMigration: false,
        cloudVault: "unknown",
      });
      return nextStatus;
    }

    if (remoteStatus === "granted" && remoteEpoch !== null) {
      saveMeta({ consentStatus: "granted", consentEpoch: remoteEpoch });
      setState({ consentStatus: "granted" });
    }
    return remoteStatus;
  } catch {
    return null;
  }
}

/**
 * Strict Art. 9 DSGVO withdrawal sequence (V1_1_CLOUD_E2E_SPEC.md §3.2):
 * 1) Persist `withdrawing` locally;
 * 2) Stop queue (`cancelPendingSync`), clear `pendingWrite`, abort in-flight requests;
 * 3) Call atomic server RPC `withdraw_cloud_consent()` (bumps epoch + deletes `backups` and `backup_snapshots`);
 * 4) Verification read on `backups` and `backup_snapshots` (both must be empty);
 * 5) Wipe DEK from memory and `keyStore`; local AppData remains untouched;
 * 6) On failure -> `deletion_failed` (sync stays blocked, retryable).
 */
export async function withdrawCloudConsent(): Promise<void> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  const snap = snapshotOwner();

  updateSettings({ autoBackup: false });
  // Step 1 & 2: persist withdrawing + halt all sync & in-flight I/O
  saveMeta({ consentStatus: "withdrawing" });
  resetSnapshotList();
  setState({
    consentStatus: "withdrawing",
    status: "idle",
    pending: false,
    message: null,
  });
  cancelPendingSync();
  pendingWrite = null;
  abortInFlightRequests();

  try {
    // Step 3: atomic server RPC
    const client = supabase as unknown as RpcClient;
    if (typeof client.rpc !== "function") {
      throw new Error(t("error.sync"));
    }
    const { data: rpcData, error: rpcError } = await client.rpc("withdraw_cloud_consent");
    if (rpcError) throw new Error(t("error.sync"));

    // Step 4: verification read (must confirm row and history are absent)
    const { data: checkData, error: checkError } = await supabase
      .from("backups")
      .select("updated_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (checkError || checkData !== null || !(await verifyNoSnapshots(snap.owner ?? ""))) {
      throw new Error(t("cloud.consent.deletionFailed"));
    }

    if (!stillOwner(snap)) return;

    const row = Array.isArray(rpcData)
      ? (rpcData[0] as { consent_epoch?: unknown } | undefined)
      : (rpcData as { consent_epoch?: unknown } | null);
    const nextEpoch =
      typeof row?.consent_epoch === "number" ? row.consent_epoch : (meta.consentEpoch ?? 0) + 1;

    // Step 5: wipe keys from memory & IndexedDB (local AppData stays untouched)
    activeVault = null;
    await clearAllKeys(keyStoreDepsForTest).catch(() => undefined);

    saveMeta({
      consentStatus: "withdrawn",
      consentEpoch: nextEpoch,
      vaultId: null,
      lastKnownRev: null,
      lastSnapshotAt: null,
      lastSyncedAt: null,
      remoteSeenAt: null,
    });
    setState({
      status: "idle",
      pending: false,
      message: null,
      lastSyncedAt: null,
      consentStatus: "withdrawn",
      vaultUnlocked: false,
      vaultId: null,
      pendingPlaintextMigration: false,
      cloudVault: "unknown",
    });
  } catch (error) {
    if (stillOwner(snap)) {
      saveMeta({ consentStatus: "deletion_failed" });
      setState({
        consentStatus: "deletion_failed",
        status: "error",
        pending: false,
        message: t("cloud.consent.deletionFailed"),
      });
    }
    throw error;
  }
}

/** Merkt sich, ob in der Cloud ein Tresor liegt (statt ihn aus lokalen Resten zu erraten). */
function observeCloudVault(payload: unknown): void {
  setState({ cloudVault: isEncryptedEnvelopeV1(payload) ? "encrypted" : "none" });
}

/** Aktueller Tresor-Umschlag aus der Cloud; `null` = es gibt dort (noch) keinen. */
async function readCloudEnvelope(): Promise<EncryptedEnvelopeV1 | null> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  const snap = snapshotOwner();
  const { data, error } = await withSyncTimeout(
    (async () => {
      // Ohne gültige Sitzung liefert RLS einfach keine Zeile: das ist kein „kein Tresor“.
      const auth = await supabase.auth.getSession();
      if (!auth.data.session) throw auth.error ?? new SessionExpiredError();
      return await supabase
        .from("backups")
        .select("payload, updated_at")
        .eq("user_id", snap.owner ?? "")
        .maybeSingle();
    })(),
  );
  if (!stillOwner(snap)) throw new StaleSyncError();
  if (error) throw error;
  observeCloudVault(data?.payload);
  if (!isEncryptedEnvelopeV1(data?.payload)) {
    if (data?.payload && isValidPayload(data.payload)) {
      setState({ pendingPlaintextMigration: true });
    }
    return null;
  }
  return data.payload;
}

/** Nach der Einwilligung: Entsperren oder Einrichten? Liest nur, schreibt nichts in die Cloud. */
export async function probeCloudVault(): Promise<"unlock" | "setup"> {
  const envelope = await readCloudEnvelope();
  if (!envelope) return "setup";
  setState({
    vaultId: envelope.vault_id,
    ...(state.vaultUnlocked ? {} : { status: "locked" as const, message: null }),
  });
  return "unlock";
}

/**
 * Neues Gerät: eine auf dem Server belegte Einwilligung (gleiche Textfassung) gilt für das Konto.
 * Lokale Entscheidungen (abgelehnt, widerrufen) werden nie überschrieben.
 */
async function adoptServerConsent(): Promise<void> {
  if (!userId || !isE2EEnforced() || effectiveConsentStatus() !== "not_asked") return;
  const snap = snapshotOwner();
  try {
    const { data, error } = await withSyncTimeout(
      (async () =>
        await supabase
          .from("user_cloud_consent" as "backups")
          .select("status, consent_epoch, policy_version")
          .eq("user_id", snap.owner ?? "")
          .maybeSingle())(),
    );
    if (error || !stillOwner(snap) || effectiveConsentStatus() !== "not_asked") return;
    const row = data as unknown as Record<string, unknown> | null;
    const epoch = row?.["consent_epoch"];
    if (row?.["status"] !== "granted" || typeof epoch !== "number") return;
    if (row["policy_version"] !== CLOUD_CONSENT_POLICY_VERSION) return;
    saveMeta({ consentStatus: "granted", consentEpoch: epoch });
    setState({ consentStatus: "granted" });
  } catch {
    /* offline: bleibt „nicht gefragt“, die Einwilligung kann weiterhin im Dialog erteilt werden */
  }
}

export async function setupCloudVault(input: {
  passphrase: string;
  accountEmail?: string | undefined;
  optIn: boolean;
  ttlMs?: number;
}): Promise<{ vaultId: string; recoveryKey: string }> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  if (effectiveConsentStatus() !== "granted") {
    throw new ConsentRequiredError();
  }
  const snap = snapshotOwner();
  if (await readCloudEnvelope()) throw new CloudVaultExistsError();

  const created = await createVault({
    userId,
    passphrase: input.passphrase,
    accountEmail: input.accountEmail,
  });
  if (!stillOwner(snap)) throw new StaleSyncError();

  activeVault = {
    scope: scopeEpoch,
    userId,
    vaultId: created.vaultId,
    dek: created.dek,
    metadata: created.metadata,
  };

  if (input.optIn) {
    await putKey(
      {
        userId,
        vaultId: created.vaultId,
        key: created.dek,
        optIn: true,
        ttlMs: input.ttlMs,
      },
      keyStoreDepsForTest,
    );
  }

  saveMeta({
    vaultId: created.vaultId,
    lastKnownRev: meta.lastKnownRev ?? 0,
  });
  setState({
    vaultUnlocked: true,
    vaultId: created.vaultId,
    status: "idle",
    message: null,
  });

  return { vaultId: created.vaultId, recoveryKey: created.recoveryKey };
}

export async function unlockCloudVault(input: {
  passphrase?: string;
  recoveryKey?: string;
  optIn: boolean;
  ttlMs?: number;
}): Promise<void> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));

  // Immer frisch lesen: das Passwort kann auf einem anderen Gerät geändert worden sein.
  const snap = snapshotOwner();
  const env = await readCloudEnvelope();
  if (!env) throw new CloudVaultMissingError();

  const dek =
    typeof input.recoveryKey === "string" && input.recoveryKey.trim().length > 0
      ? await unwrapWithRecoveryKey({
          envelope: env,
          userId,
          recoveryKey: input.recoveryKey,
        })
      : await unwrapWithPassphrase({
          envelope: env,
          userId,
          passphrase: input.passphrase ?? "",
        });
  if (!stillOwner(snap)) throw new StaleSyncError();

  activeVault = {
    scope: scopeEpoch,
    userId,
    vaultId: env.vault_id,
    dek,
    metadata: {
      kdf: { ...env.kdf },
      wrappedDek: { ...env.wrappedDek },
      wrappedDekRecovery: { ...env.wrappedDekRecovery },
    },
  };

  if (input.optIn) {
    await putKey(
      {
        userId,
        vaultId: env.vault_id,
        key: dek,
        optIn: true,
        ttlMs: input.ttlMs,
      },
      keyStoreDepsForTest,
    );
  }

  saveMeta({ vaultId: env.vault_id });
  setState({
    vaultUnlocked: true,
    vaultId: env.vault_id,
    status: "idle",
    message: null,
  });

  await autoSync();
}

export async function changeVaultPassphrase(input: {
  currentPassphrase?: string;
  recoveryKey?: string;
  newPassphrase: string;
  accountEmail?: string | undefined;
  optIn?: boolean;
  ttlMs?: number;
}): Promise<void> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  if (effectiveConsentStatus() !== "granted") throw new ConsentRequiredError();

  const { data, error } = await supabase
    .from("backups")
    .select("payload, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.payload || !isEncryptedEnvelopeV1(data.payload)) {
    throw new VaultLockedError();
  }
  const observedToken =
    typeof data.updated_at === "string" && data.updated_at !== "" ? data.updated_at : null;

  const rotated =
    typeof input.recoveryKey === "string" && input.recoveryKey.trim().length > 0
      ? await rewrapWithNewPassphrase({
          envelope: data.payload,
          userId,
          recoveryKey: input.recoveryKey,
          newPassphrase: input.newPassphrase,
          accountEmail: input.accountEmail,
        })
      : await rewrapWithNewPassphrase({
          envelope: data.payload,
          userId,
          currentPassphrase: input.currentPassphrase ?? "",
          newPassphrase: input.newPassphrase,
          accountEmail: input.accountEmail,
        });

  const token = nextToken(observedToken);
  const outcome = await casWrite({
    table: supabase.from("backups") as unknown as BackupsTable,
    userId,
    observedToken,
    payload: rotated.envelope,
    token,
  });
  if (outcome.kind === "stale") throw new CasStaleError();
  if (outcome.kind === "account-gone") {
    accountGoneScope = scopeEpoch;
    throw new AccountGoneError();
  }
  if (outcome.kind === "forbidden") {
    await refreshRemoteConsentStatus();
    throw new ConsentRevokedError();
  }
  if (outcome.kind !== "written") throw new Error(t("error.sync"), { cause: outcome });

  activeVault = {
    scope: scopeEpoch,
    userId,
    vaultId: rotated.envelope.vault_id,
    dek: rotated.dek,
    metadata: {
      kdf: { ...rotated.envelope.kdf },
      wrappedDek: { ...rotated.envelope.wrappedDek },
      wrappedDekRecovery: { ...rotated.envelope.wrappedDekRecovery },
    },
  };
  if (input.optIn) {
    await putKey(
      {
        userId,
        vaultId: rotated.envelope.vault_id,
        key: rotated.dek,
        optIn: true,
        ttlMs: input.ttlMs,
      },
      keyStoreDepsForTest,
    );
  }
  saveMeta({
    lastSyncedAt: outcome.updatedAtMs,
    remoteSeenAt: outcome.updatedAtMs,
    vaultId: rotated.envelope.vault_id,
  });
  setState({
    vaultUnlocked: true,
    vaultId: rotated.envelope.vault_id,
    lastSyncedAt: outcome.updatedAtMs,
  });
}

/**
 * Destructive reset when both passphrase and Recovery Key are lost (V1_1_CLOUD_E2E_SPEC.md §2.2).
 * Deletes the unrecoverable remote row, wipes keyStore, creates a fresh vault, and pushes local data.
 */
export async function resetCloudVault(input: {
  passphrase: string;
  accountEmail?: string | undefined;
  optIn: boolean;
  ttlMs?: number;
}): Promise<{ vaultId: string; recoveryKey: string }> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  if (effectiveConsentStatus() !== "granted") throw new ConsentRequiredError();

  cancelPendingSync();
  pendingWrite = null;
  abortInFlightRequests();

  // Snapshots of the old vault can never be decrypted again: remove them with the old cloud copy.
  await deleteAllSnapshots(userId).catch(() => {
    throw new Error(t("error.sync"));
  });
  resetSnapshotList();
  const { error: delError } = await supabase.from("backups").delete().eq("user_id", userId);
  if (delError) throw new Error(t("error.sync"));

  activeVault = null;
  await clearAllKeys(keyStoreDepsForTest).catch(() => undefined);

  saveMeta({
    vaultId: null,
    lastKnownRev: 0,
    lastSnapshotAt: null,
    lastSyncedAt: null,
    remoteSeenAt: null,
  });

  const created = await setupCloudVault(input);
  await backupNow();
  return created;
}

/** Manual vault lock ("Tresor sperren"): clears DEK from memory and IndexedDB immediately. */
export async function lockVault(): Promise<void> {
  cancelPendingSync();
  activeVault = null;
  await clearAllKeys(keyStoreDepsForTest).catch(() => undefined);
  setState({
    status: "locked",
    vaultUnlocked: false,
    message: null,
  });
}

/**
 * Push local payload. Clears change marks after success.
 * When `preserveIfNewerThan` is set (autoSync), marks that were bumped *during*
 * the sync (≠ watermark) are kept so pending retry still runs.
 */
async function push(
  data: AppData,
  preserveIfNewerThan: { local: number | null; work: number | null } | undefined,
  isCurrent: (() => boolean) | undefined,
  /** Exakter `updated_at`-String der zuletzt beobachteten Cloud-Zeile; `null` = es gab keine. */
  observedToken: string | null,
  /** Optional minimum revision observed on remote (e.g. conflict resolution keeping local). */
  remoteRev?: number | null,
  signal?: AbortSignal,
): Promise<EncryptedEnvelopeV1 | null> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  // Owner guard: only ever upload data that was loaded from THIS account's namespace.
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  assertNotAborted(signal);

  const e2e = isE2EEnforced();
  let nextRev: number | null = null;
  let envelope: EncryptedEnvelopeV1 | null = null;
  const plainPayload = payloadOf(data);

  if (e2e) {
    if (effectiveConsentStatus() !== "granted") {
      throw new ConsentRequiredError();
    }
    if (!activeVault || activeVault.scope !== scopeEpoch || activeVault.userId !== userId) {
      throw new VaultLockedError();
    }
    const baseRev = Math.max(meta.lastKnownRev ?? 0, remoteRev ?? 0);
    nextRev = baseRev + 1;
    const consentEpoch = meta.consentEpoch ?? 1;
    envelope = await encryptPayload({
      dek: activeVault.dek,
      userId,
      vaultId: activeVault.vaultId,
      rev: nextRev,
      consentEpoch,
      metadata: activeVault.metadata,
      payload: plainPayload,
    });
  }

  assertNotAborted(signal);
  // Vor dem await festhalten: wohin die Metadaten gehören.
  const snap = snapshotOwner();
  // Phase 5.26 (R-4): bedingtes Schreiben (Compare-and-Swap) statt blindem `upsert`: ein vorhandener Stand wird nur
  // ersetzt, wenn `updated_at` noch genau dem beobachteten Token entspricht; ohne beobachtete Zeile wird eingefügt.
  // Ältere App-Versionen und direkte API-Aufrufer schreiben weiterhin blind (siehe cloud-cas.ts, GRENZEN).
  const token = nextToken(observedToken);
  const outcome = await casWrite({
    table: supabase.from("backups") as unknown as BackupsTable,
    userId,
    observedToken,
    payload: envelope ?? plainPayload,
    token,
  });
  // Post-await-Guard: Konto/Scope gewechselt oder der Sync-Lauf wurde bereits
  // abgebrochen (z. B. Timeout/Widerruf) → keine Meta, kein markBackup, kein "synced".
  if (!stillOwner(snap) || (isCurrent && !isCurrent()) || signal?.aborted) {
    throw new StaleSyncError();
  }
  if (outcome.kind === "stale") throw new CasStaleError();
  if (outcome.kind === "account-gone") {
    accountGoneScope = scopeEpoch;
    throw new AccountGoneError();
  }
  if (outcome.kind === "forbidden" && e2e) {
    const updatedConsent = await refreshRemoteConsentStatus();
    if (updatedConsent === "withdrawn" || updatedConsent === "not_asked") {
      throw new ConsentRevokedError();
    }
  }
  if (outcome.kind === "ambiguous") {
    // R6: Ergebnis unklar – merken, damit der nächste Abgleich die eigene Schreibung nicht als Konflikt wertet.
    pendingWrite = {
      scope: scopeEpoch,
      write: {
        observedToken,
        attemptedToken: token,
        fingerprint: payloadFingerprint(plainPayload),
        at: Date.now(),
      },
    };
  }
  if (outcome.kind !== "written") throw new Error(t("error.sync"), { cause: outcome });
  const ts = outcome.updatedAtMs;
  let nextLocal: number | null = null;
  let nextWork: number | null = null;
  if (preserveIfNewerThan) {
    if (meta.localChangedAt !== null && meta.localChangedAt !== preserveIfNewerThan.local) {
      nextLocal = meta.localChangedAt;
    }
    const workNow = meta.localWorkChangedAt ?? null;
    if (workNow !== null && workNow !== preserveIfNewerThan.work) {
      nextWork = workNow;
    }
  }
  saveMeta({
    lastSyncedAt: ts,
    remoteSeenAt: ts,
    localChangedAt: nextLocal,
    localWorkChangedAt: nextWork,
    localWorkFingerprint: workFingerprint(data),
    wizardPendingFirstSync: false,
    ...(e2e && nextRev !== null
      ? { lastKnownRev: nextRev, vaultId: activeVault?.vaultId ?? meta.vaultId ?? null }
      : {}),
  });
  if (e2e) {
    setState({ pendingPlaintextMigration: false, cloudVault: "encrypted" });
  }
  // Auch automatische Backups als frisch markieren, sonst meldet die
  // Backup-Erinnerung fälschlich einen veralteten Stand.
  markBackup();
  return envelope;
}

type RemoteBackup = {
  payload: AppData;
  updatedAt: number;
  /** Exakter `updated_at`-String (Token für das bedingte Schreiben); `null`, wenn nicht lesbar. */
  token: string | null;
  rev?: number | null;
  vaultId?: string | null;
  legacyPlaintext?: boolean;
};

async function fetchRemote(signal?: AbortSignal): Promise<RemoteBackup | null> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  assertNotAborted(signal);
  const scopeAtStart = scopeEpoch;
  const { data, error } = await supabase
    .from("backups")
    .select("payload, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  assertNotAborted(signal);
  if (error) throw error;
  if (scopeAtStart === scopeEpoch) observeCloudVault(data?.payload);
  if (!data?.payload) {
    if (scopeAtStart === scopeEpoch) settlePendingWrite(null);
    return null;
  }

  const updatedAt = data.updated_at ? new Date(data.updated_at).getTime() : 0;
  const token =
    typeof data.updated_at === "string" && data.updated_at !== "" ? data.updated_at : null;

  // v1.1 E2E encrypted envelope path
  if (isEncryptedEnvelopeV1(data.payload)) {
    const env = data.payload;
    let dek: CryptoKey | null =
      activeVault &&
      activeVault.scope === scopeEpoch &&
      activeVault.userId === userId &&
      activeVault.vaultId === env.vault_id
        ? activeVault.dek
        : null;

    if (!dek) {
      dek = await getKey({ userId, vaultId: env.vault_id }, keyStoreDepsForTest);
      assertNotAborted(signal);
      if (dek) {
        activeVault = {
          scope: scopeEpoch,
          userId,
          vaultId: env.vault_id,
          dek,
          metadata: {
            kdf: { ...env.kdf },
            wrappedDek: { ...env.wrappedDek },
            wrappedDekRecovery: { ...env.wrappedDekRecovery },
          },
        };
        setState({ vaultUnlocked: true, vaultId: env.vault_id });
      }
    }

    if (!dek) {
      setState({ status: "locked", vaultUnlocked: false, vaultId: env.vault_id, message: null });
      throw new VaultLockedError();
    }

    // Anti-rollback & vault-mismatch checks (V1_1_CLOUD_E2E_SPEC.md §2.3)
    if (meta.vaultId && env.vault_id !== meta.vaultId) {
      throw new RollbackDetectedError("Cloud vault identifier does not match local vault");
    }
    if (meta.vaultId === env.vault_id && meta.lastKnownRev != null && env.rev < meta.lastKnownRev) {
      throw new RollbackDetectedError("Cloud backup revision is older than last known revision");
    }

    const decrypted = await decryptPayload<AppData>({
      dek,
      userId,
      envelope: env,
    });
    assertNotAborted(signal);
    if (!isValidPayload(decrypted)) throw new Error(t("error.syncPayload"));

    // Keep latest vault metadata & highest verified rev
    if (activeVault && activeVault.vaultId === env.vault_id) {
      activeVault.metadata = {
        kdf: { ...env.kdf },
        wrappedDek: { ...env.wrappedDek },
        wrappedDekRecovery: { ...env.wrappedDekRecovery },
      };
    }
    const highestRev = Math.max(meta.lastKnownRev ?? 0, env.rev);
    saveMeta({ vaultId: env.vault_id, lastKnownRev: highestRev });

    const remote: RemoteBackup = {
      payload: decrypted,
      updatedAt,
      token,
      rev: env.rev,
      vaultId: env.vault_id,
    };
    if (scopeAtStart === scopeEpoch) settlePendingWrite(remote);
    return remote;
  }

  // Legacy plaintext backup path (either v1.0 unit-test mock or pre-v1.1 migration)
  if (!isValidPayload(data.payload)) throw new Error(t("error.syncPayload"));
  const remote: RemoteBackup = {
    payload: data.payload as unknown as AppData,
    updatedAt,
    token,
    legacyPlaintext: isE2EEnforced(),
  };
  if (remote.legacyPlaintext) {
    setState({ pendingPlaintextMigration: true });
  }
  // R6: ein offener, zuvor unklarer Schreibversuch wird hier geklärt – nur, wenn der Scope seit Beginn des Lesens gleich blieb.
  if (scopeAtStart === scopeEpoch) settlePendingWrite(remote);
  return remote;
}

let applyingRemote = false;

function applyRemote(remote: { payload: AppData; updatedAt: number }) {
  // Der laufende Timer wird bewusst nie in die Cloud geschrieben (`payloadOf`).
  // Beim Wiederherstellen darf er deshalb auch nicht gelöscht werden – sonst
  // verliert der Nutzer die bereits laufende, noch nicht gespeicherte Zeit.
  // PIN / WebAuthn bleiben gerätelokal (`mergeDeviceAuthFromLocal`).
  const local = getData();
  const runningTimer = local.timer ?? null;
  const authMerged = mergeDeviceAuthFromLocal(remote.payload, local);
  // QA P3-R3-144-e: lokale O-2-Bestätigungen nicht durch einen fremden
  // Gesamtstand verlieren; nicht mehr passende verwirft danach `commit`.
  const confirmations = mergeSickConfirmationsForRestore(
    authMerged.settings?.sickContinuousConfirmations,
    local.settings.sickContinuousConfirmations,
    Array.isArray(authMerged.shifts) ? authMerged.shifts : [],
    Array.isArray(authMerged.jobs) ? authMerged.jobs : [],
  );
  const merged = confirmations.length
    ? {
        ...authMerged,
        settings: { ...authMerged.settings, sickContinuousConfirmations: confirmations },
      }
    : authMerged;
  // Empty/partial / Skip-era cloud backups must not complete onboarding.
  // Only isWizardComplete (onboarded + jobs|wizardCompletedAt) may close the wizard.
  // Incomplete remotes force onboarded:false but KEEP jobs/shifts (no silent deletes).
  const remoteComplete = isWizardComplete(merged.settings, merged.jobs);
  const safePayload = remoteComplete
    ? merged
    : {
        ...merged,
        settings: { ...merged.settings, onboarded: false },
      };
  applyingRemote = true;
  try {
    replaceAll({ ...safePayload, timer: runningTimer });
  } finally {
    applyingRemote = false;
  }
  if (remoteComplete) {
    clearOnboardingDraft();
  }
  saveMeta({
    lastSyncedAt: Date.now(),
    remoteSeenAt: remote.updatedAt,
    localChangedAt: null,
    localWorkChangedAt: null,
    localWorkFingerprint: workFingerprint(safePayload),
    wizardPendingFirstSync: false,
  });
}

/**
 * Klartext-Kopie vor v1.1: darf sie jetzt verschlüsselt ersetzt werden? Ja bei gleicher Arbeit oder
 * wenn das Gerät leer ist (dann wird sie zuerst übernommen); sonst entscheidet der Nutzer im Konflikt.
 */
function takeOverLegacyPlaintext(remote: RemoteBackup): boolean {
  if (!remote.legacyPlaintext || activeVault?.userId !== userId) return false;
  const local = getData();
  const ignoreJobs = !local.settings.onboarded || Boolean(meta.wizardPendingFirstSync);
  if (local.shifts.length === 0 && (local.jobs.length === 0 || ignoreJobs)) {
    applyRemote(remote);
    return true;
  }
  return workFingerprint(local) === workFingerprint(remote.payload);
}

/* ---------- Öffentliche Aktionen ---------- */

export async function backupNow(): Promise<void> {
  const envelope = await runBackup(false);
  if (envelope) await snapshotWrittenBackup(envelope, "manual");
}

/**
 * Sichern mit bedingtem Schreiben (R-4). Der Cloud-Stand wird zuerst gelesen: Hat er sich seit dem letzten Abgleich dieses
 * Geräts geändert (oder kennt das Gerät ihn nicht), wird NICHT überschrieben, sondern ein Konflikt gemeldet. Nur nach der
 * ausdrücklichen Entscheidung "lokalen Stand behalten" (`afterConflictDecision`) wird der frisch gelesene Stand ersetzt –
 * auch dann nur, solange er sich bis zum Schreiben nicht erneut geändert hat.
 */
async function runBackup(afterConflictDecision: boolean): Promise<EncryptedEnvelopeV1 | null> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  if (isE2EEnforced() && effectiveConsentStatus() !== "granted") {
    throw new ConsentRequiredError();
  }
  // Mutex: do not overlap forever with autoSync / another manual sync.
  if (syncing) throw new Error(t("error.sync"));
  syncing = true;
  const epoch = ++syncEpoch;
  const signal = beginInFlightSignal();
  setState({ status: "syncing", message: null });
  armSyncWatchdog(epoch);
  const snap = snapshotOwner();
  try {
    const envelope = await withSyncTimeout(
      (async () => {
        const remote = await fetchRemote(signal);
        if (epoch !== syncEpoch || signal.aborted) throw new StaleSyncError();
        if (!stillOwner(snap)) throw new StaleSyncError();
        if (remote && remote.token === null) throw new Error(t("error.sync"));
        if (
          remote &&
          !afterConflictDecision &&
          remote.updatedAt !== meta.remoteSeenAt &&
          !takeOverLegacyPlaintext(remote)
        ) {
          throw new CasStaleError();
        }
        return await push(
          getData(),
          undefined,
          () => epoch === syncEpoch,
          remote?.token ?? null,
          remote?.rev ?? null,
          signal,
        );
      })(),
    );
    // Lauf wurde abgebrochen (Kontowechsel/Timeout): nie als Erfolg melden.
    if (epoch !== syncEpoch || signal.aborted) throw new StaleSyncError();
    if (!stillOwner(snap)) throw new StaleSyncError();
    setState({ status: "synced", pending: false, message: null, lastSyncedAt: meta.lastSyncedAt });
    return envelope;
  } catch (error) {
    abandonManualRun(epoch, error);
    throw error;
  } finally {
    if (epoch === syncEpoch) {
      clearSyncWatchdog();
      syncing = false;
    }
  }
}

/** Gemeinsames Ende eines fehlgeschlagenen manuellen Laufs (Sichern / Version wiederherstellen). */
function abandonManualRun(epoch: number, error: unknown): void {
  if (error instanceof StaleSyncError) abandonStaleEpoch(epoch);
  else if (error instanceof CasStaleError) abandonWithConflict(epoch);
  else if (error instanceof VaultLockedError) {
    if (epoch === syncEpoch) {
      clearSyncWatchdog();
      syncing = false;
      syncEpoch += 1;
      setState({ status: "locked", vaultUnlocked: false, message: null });
    }
  } else if (error instanceof ConsentRevokedError) {
    if (epoch === syncEpoch) {
      clearSyncWatchdog();
      syncing = false;
      syncEpoch += 1;
    }
  } else abandonSyncEpoch(epoch, error);
}

/* ---------- Backup-Verlauf (v1.2, unveränderliche E2E-Versionen) ---------- */

/** Nebenläufige Sicherungsversionen dürfen „Laden" höchstens so lange aufhalten. */
const PRE_RESTORE_TIMEOUT_MS = 5_000;

function requireVault(): ActiveVaultSession {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  if (effectiveConsentStatus() !== "granted") throw new ConsentRequiredError();
  if (!activeVault || activeVault.scope !== scopeEpoch || activeVault.userId !== userId) {
    throw new VaultLockedError();
  }
  return activeVault;
}

export async function listBackupSnapshots(): Promise<BackupSnapshotMeta[]> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (effectiveConsentStatus() !== "granted") throw new ConsentRequiredError();
  try {
    return await withSyncTimeout(fetchSnapshotList(userId));
  } catch {
    failSnapshotList();
    throw new Error(t("cloud.history.loadError"));
  }
}

export async function createBackupSnapshot(
  envelope: EncryptedEnvelopeV1,
  options: CreateSnapshotOptions,
): Promise<void> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (effectiveConsentStatus() !== "granted") throw new ConsentRequiredError();
  await insertSnapshot(userId, envelope, options);
  // Geöffneter Verlauf lädt die Liste daraufhin neu.
  resetSnapshotList();
}

/**
 * Version einer bereits erfolgreich geschriebenen Sicherung ablegen. Wirft nie: ein Fehler im
 * Verlauf darf die Hauptsicherung nicht als fehlgeschlagen erscheinen lassen.
 */
async function snapshotWrittenBackup(
  envelope: EncryptedEnvelopeV1,
  reason: "manual" | "auto_daily",
): Promise<void> {
  const snap = snapshotOwner();
  const owner = userId;
  if (!owner) return;
  try {
    await withSyncTimeout(
      (async () => {
        if (reason === "auto_daily") {
          if (!isAutoSnapshotDue(meta.lastSnapshotAt ?? null)) return;
          const latest = await fetchLatestSnapshotAt(owner);
          if (!stillOwner(snap)) return;
          if (!isAutoSnapshotDue(latest)) {
            saveMeta({ lastSnapshotAt: latest });
            return;
          }
        }
        await createBackupSnapshot(envelope, {
          reason,
          sourceRev: envelope.rev,
          consentEpoch: envelope.consent_epoch,
        });
        if (stillOwner(snap)) saveMeta({ lastSnapshotAt: Date.now() });
      })(),
    );
  } catch (error) {
    console.warn("[cloud] backup snapshot failed; main backup is unaffected", errorCode(error));
  }
}

/** Nur Code/Name protokollieren – nie Nutzlast oder Servermeldung. */
function errorCode(error: unknown): string {
  if (!error || typeof error !== "object") return "unknown";
  const { code, name } = error as { code?: unknown; name?: unknown };
  return String(code || name || "unknown");
}

function hasLocalContent(data: AppData): boolean {
  return Object.values(data).some((value) => Array.isArray(value) && value.length > 0);
}

/** Aktuellen lokalen Stand als Rückfallpunkt ablegen; ohne lokale Daten ein No-op. */
async function snapshotBeforeRestore(): Promise<void> {
  const data = getData();
  if (!hasLocalContent(data)) return;
  const vault = requireVault();
  const rev = Math.max(meta.lastKnownRev ?? 0, 1);
  const consentEpoch = meta.consentEpoch ?? 1;
  const envelope = await encryptPayload({
    dek: vault.dek,
    userId: vault.userId,
    vaultId: vault.vaultId,
    rev,
    consentEpoch,
    metadata: vault.metadata,
    payload: payloadOf(data),
  });
  await createBackupSnapshot(envelope, { reason: "pre_restore", sourceRev: rev, consentEpoch });
}

export type BackupSnapshotPreview = SnapshotSummary & { appData: AppData };

export async function previewBackupSnapshot(snapshotId: string): Promise<BackupSnapshotPreview> {
  const vault = requireVault();
  const snap = snapshotOwner();
  const envelope = await withSyncTimeout(fetchSnapshotEnvelope(vault.userId, snapshotId)).catch(
    (error: unknown) => {
      if (error instanceof EnvelopeCorruptError) throw error;
      throw new Error(t("cloud.history.loadError"));
    },
  );
  const appData = await decryptPayload<AppData>({
    dek: vault.dek,
    userId: vault.userId,
    envelope,
    expectedVaultId: vault.vaultId,
  });
  if (!stillOwner(snap)) throw new StaleSyncError();
  if (!isValidPayload(appData)) throw new Error(t("error.syncPayload"));
  return { ...summarizeSnapshot(appData), appData };
}

/**
 * Version aus dem Verlauf wiederherstellen. Der alte Stand wird als NEUE Revision (`rev + 1`)
 * gesichert, damit der Rollback-Schutz auf keinem Gerät anschlägt. Ersetzt wird erst, wenn der
 * lokale Stand als Rückfallpunkt gespeichert ist und die Cloud keine ungesehene Änderung enthält.
 */
export async function restoreBackupSnapshot(snapshotId: string): Promise<void> {
  requireVault();
  if (syncing) throw new Error(t("error.sync"));
  const { appData } = await previewBackupSnapshot(snapshotId);
  if (syncing) throw new Error(t("error.sync"));
  syncing = true;
  const epoch = ++syncEpoch;
  const signal = beginInFlightSignal();
  const snap = snapshotOwner();
  const assertCurrent = () => {
    if (epoch !== syncEpoch || signal.aborted || !stillOwner(snap)) throw new StaleSyncError();
  };
  setState({ status: "syncing", message: null });
  armSyncWatchdog(epoch);
  try {
    await withSyncTimeout(
      (async () => {
        const remote = await fetchRemote(signal);
        assertCurrent();
        if (remote && remote.token === null) throw new Error(t("error.sync"));
        if (remote && remote.updatedAt !== meta.remoteSeenAt) throw new CasStaleError();
        await snapshotBeforeRestore().catch(() => {
          throw new Error(t("cloud.history.preRestoreFailed"));
        });
        assertCurrent();
        const syncedAt = remote?.updatedAt ?? null;
        applyRemote({ payload: appData, updatedAt: syncedAt ?? 0 });
        // Bis zur bestätigten Schreibung gilt der Stand als ungesicherte lokale Änderung.
        const changedAt = Math.max(Date.now(), (syncedAt ?? 0) + 1);
        saveMeta({
          lastSyncedAt: syncedAt,
          remoteSeenAt: syncedAt,
          localChangedAt: changedAt,
          localWorkChangedAt: changedAt,
        });
        await push(
          getData(),
          undefined,
          () => epoch === syncEpoch,
          remote?.token ?? null,
          remote?.rev ?? null,
          signal,
        );
      })(),
    );
    assertCurrent();
    setState({ status: "synced", pending: false, message: null, lastSyncedAt: meta.lastSyncedAt });
  } catch (error) {
    abandonManualRun(epoch, error);
    throw error;
  } finally {
    if (epoch === syncEpoch) {
      clearSyncWatchdog();
      syncing = false;
    }
  }
}

export async function restoreNow(): Promise<boolean> {
  if (!userId) throw new Error(t("error.notSignedIn"));
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  if (syncing) throw new Error(t("error.sync"));
  syncing = true;
  const epoch = ++syncEpoch;
  const signal = beginInFlightSignal();
  const snap = snapshotOwner();
  setState({ status: "syncing", message: null });
  armSyncWatchdog(epoch);
  try {
    const remote = await withSyncTimeout(fetchRemote(signal));
    // Abgebrochen (z. B. Kontowechsel per Auth-Event): still beenden statt
    // „keine Cloud-Sicherung gefunden“ (false ist echtes „nicht gefunden“).
    if (epoch !== syncEpoch || signal.aborted) throw new StaleSyncError();
    // Post-await-Guard: kein applyRemote/saveMeta in einen anderen Namensraum.
    if (!stillOwner(snap)) throw new StaleSyncError();
    if (!remote) {
      setState({ status: "idle", message: null });
      return false;
    }
    if (isE2EEnforced() && activeVault) {
      armSyncWatchdog(epoch);
      await withSyncTimeout(snapshotBeforeRestore(), PRE_RESTORE_TIMEOUT_MS).catch(
        (error: unknown) => console.warn("[cloud] pre-restore snapshot failed", errorCode(error)),
      );
      if (epoch !== syncEpoch || signal.aborted || !stillOwner(snap)) throw new StaleSyncError();
    }
    applyRemote(remote);
    setState({ status: "synced", pending: false, message: null, lastSyncedAt: meta.lastSyncedAt });
    return true;
  } catch (error) {
    if (error instanceof StaleSyncError) abandonStaleEpoch(epoch);
    else if (error instanceof VaultLockedError) {
      if (epoch === syncEpoch) {
        clearSyncWatchdog();
        syncing = false;
        syncEpoch += 1;
        setState({ status: "locked", vaultUnlocked: false, message: null });
      }
    } else abandonSyncEpoch(epoch, error);
    throw error;
  } finally {
    if (epoch === syncEpoch) {
      clearSyncWatchdog();
      syncing = false;
    }
  }
}

/** Nutzerentscheidung bei einem Konflikt. */
export async function resolveConflict(keep: "local" | "cloud"): Promise<void> {
  if (keep === "local") await runBackup(true);
  else {
    await restoreNow();
    // Übernommene Klartext-Kopie sofort verschlüsselt zurückschreiben.
    if (state.pendingPlaintextMigration && activeVault) await runBackup(false);
  }
}

function failed(error: unknown) {
  const offline = isOffline();
  setState({
    status: offline ? "offline" : "error",
    pending: true,
    message: offline ? null : errorMessage(error),
  });
}

/* ---------- Automatischer Abgleich ---------- */

/**
 * Nur ein Abgleich gleichzeitig: „online"-Event, Retry und der debouncete
 * Push können sonst parallel laufen, denselben Cloud-Stand doppelt schreiben
 * und mit ihren Metadaten überkreuz landen.
 */
let syncing = false;
/** Bumped whenever a sync attempt starts (or is force-failed) so stale timers cannot clobber a newer run. */
let syncEpoch = 0;
let syncWatchdog: ReturnType<typeof setTimeout> | null = null;

function clearSyncWatchdog() {
  if (syncWatchdog !== null) {
    globalThis.clearTimeout(syncWatchdog);
    syncWatchdog = null;
  }
}

/**
 * Invalidate this sync run so late Promise.race losers cannot mutate or overwrite UI.
 * Bumps syncEpoch (same as forceFailStuckSync) and surfaces error/offline.
 */
function abandonSyncEpoch(epoch: number, error: unknown): void {
  if (epoch !== syncEpoch) return;
  clearSyncWatchdog();
  syncing = false;
  syncEpoch += 1;
  failed(error);
}

/**
 * Konto/Scope hat während eines manuellen Abgleichs gewechselt: Lauf still
 * beenden – kein Fehlerstatus (der neue Namensraum hat seinen eigenen Stand).
 */
function abandonStaleEpoch(epoch: number): void {
  if (epoch !== syncEpoch) return;
  clearSyncWatchdog();
  syncing = false;
  syncEpoch += 1;
  setState({ status: "idle", message: null });
}

/**
 * R-4: Die Cloud hat sich geändert, der Schreibversuch wurde abgelehnt (nichts überschrieben). Manuelle Aktion: Konflikt
 * melden, der Nutzer entscheidet.
 */
function abandonWithConflict(epoch: number): void {
  if (epoch !== syncEpoch) return;
  clearSyncWatchdog();
  syncing = false;
  syncEpoch += 1;
  setState({ status: "conflict", pending: true, message: null });
}

/** Höchstens so viele aufeinanderfolgende abgelehnte automatische Schreibversuche, dann Fehler statt Schleife. */
const MAX_STALE_WRITE_RETRIES = 3;
let staleWriteRetries = 0;

/**
 * R-4: Automatischer Abgleich: der bedingte Schreibversuch wurde abgelehnt, weil jemand dazwischen geschrieben hat.
 * Nichts wurde überschrieben; der Abgleich wird kurz darauf von vorn begonnen (neu lesen, neu entscheiden: wiederherstellen,
 * Konflikt oder – bei gleichem Inhalt – stille Neu-Basis).
 */
function abandonAfterStaleWrite(epoch: number): void {
  if (epoch !== syncEpoch) return;
  clearSyncWatchdog();
  syncing = false;
  syncEpoch += 1;
  staleWriteRetries += 1;
  if (staleWriteRetries > MAX_STALE_WRITE_RETRIES) {
    staleWriteRetries = 0;
    failed(new CasStaleError());
    return;
  }
  setState({ status: "idle", pending: true, message: null });
  if (timeout) clearTimeout(timeout);
  timeout = setTimeout(() => {
    if (isOffline()) {
      setState({ status: "offline", pending: true });
      return;
    }
    void autoSync();
  }, 500);
}

/**
 * Hard wall-clock failsafe: if status is still "syncing" after SYNC_TIMEOUT_MS for
 * this epoch, force error/offline. Independent of Promise.race (which alone left
 * prod UI stuck past 15s when I/O hung or sync restarted).
 */
function armSyncWatchdog(epoch: number) {
  clearSyncWatchdog();
  syncWatchdog = globalThis.setTimeout(() => {
    syncWatchdog = null;
    if (epoch !== syncEpoch) return;
    if (getSyncState().status !== "syncing") return;
    abandonSyncEpoch(epoch, new DOMException("Sync timed out", "TimeoutError"));
  }, SYNC_TIMEOUT_MS);
}

/** UI failsafe: clear a stuck "syncing" status (e.g. if Promise.race did not land). */
export function forceFailStuckSync(): void {
  if (getSyncState().status !== "syncing") return;
  clearSyncWatchdog();
  syncing = false;
  syncEpoch += 1;
  failed(new DOMException("Sync timed out", "TimeoutError"));
}

async function autoSync(): Promise<void> {
  if (!userId) return;
  // Owner guard: never sync data of another namespace (guest/demo/other account).
  if (!ownsLoadedData()) return;
  // T-20: Konto in der Cloud nicht mehr vorhanden – keine automatischen Versuche bis Scope-Wechsel/Neuladen.
  if (accountGoneScope === scopeEpoch) return;
  // v1.1 Art. 9 DSGVO: do not sync unless consent is granted.
  if (isE2EEnforced() && effectiveConsentStatus() !== "granted") {
    return;
  }
  if (isOffline()) {
    setState({ status: "offline", pending: true });
    return;
  }
  if (syncing) {
    // Läuft bereits – der laufende Durchgang erkennt die neue Änderung selbst.
    setState({ pending: true });
    return;
  }
  syncing = true;
  const epoch = ++syncEpoch;
  const signal = beginInFlightSignal();
  // Änderungsmarke zu Beginn: Änderungen *während* des Abgleichs dürfen nicht
  // als "gesichert" gelten, sonst landen sie nie in der Cloud.
  const changedAtStart = meta.localChangedAt;
  const workChangedAtStart = meta.localWorkChangedAt ?? null;
  const snap = snapshotOwner();
  let written: EncryptedEnvelopeV1 | null = null;
  setState({ status: "syncing", message: null });
  armSyncWatchdog(epoch);
  try {
    // Single wall-clock race for fetch+decide+push (not per-call clocks that can stack).
    await withSyncTimeout(
      (async () => {
        const local = getData();
        const remote = await fetchRemote(signal);
        // After forceFail / watchdog / timeout abandon, late fetch must not mutate.
        if (epoch !== syncEpoch || signal.aborted) return;
        // Mid-flight-Guard: Namensraum/Konto während des Fetch gewechselt → weder
        // Re-Baseline, Konfliktstatus, Restore noch Push (alles würde fremde Meta treffen).
        if (!stillOwner(snap)) return;

        // One-time migration of legacy plaintext backup -> encrypted envelope v:1 (V1_1_CLOUD_E2E_SPEC.md §3.3)
        if (remote?.legacyPlaintext) {
          if (!activeVault || activeVault.scope !== scopeEpoch || activeVault.userId !== userId) {
            setState({
              status: "locked",
              vaultUnlocked: false,
              pendingPlaintextMigration: true,
              message: null,
            });
            return;
          }
          if (!takeOverLegacyPlaintext(remote) && remote.updatedAt !== meta.remoteSeenAt) {
            setState({ status: "conflict", pending: true, message: null });
            return;
          }
          written = await push(
            getData(),
            { local: changedAtStart, work: workChangedAtStart },
            () => epoch === syncEpoch,
            remote.token,
            0,
            signal,
          );
          if (epoch !== syncEpoch || signal.aborted) return;
          setState({
            status: "synced",
            pending: false,
            pendingPlaintextMigration: false,
            message: null,
            lastSyncedAt: meta.lastSyncedAt,
          });
          return;
        }

        const hasLocalWorkData = local.shifts.length > 0;
        const hasLocalJobs = local.jobs.length > 0;
        const localFp = workFingerprint(local);
        const remoteFp = remote ? workFingerprint(remote.payload) : null;
        const workEqual = remote !== null && localFp === remoteFp;

        // Quiet re-baseline when work is semantically identical (normalize-safe FP).
        // Covers lost baseline (lastSyncedAt=null) and stale marks that would
        // otherwise false-conflict (remoteIsNew && localWorkIsNew with equal work).
        // No replaceAll / upsert — settings drift can wait for a later push.
        const quietRebaseline = () => {
          if (!remote) return;
          saveMeta({
            lastSyncedAt: remote.updatedAt,
            remoteSeenAt: remote.updatedAt,
            localChangedAt: null,
            localWorkChangedAt: null,
            localWorkFingerprint: localFp,
            wizardPendingFirstSync: false,
          });
          setState({
            status: "synced",
            pending: false,
            message: null,
            lastSyncedAt: meta.lastSyncedAt,
          });
        };

        if (workEqual && meta.lastSyncedAt == null && (hasLocalWorkData || hasLocalJobs)) {
          quietRebaseline();
          return;
        }

        const ignoreLocalJobsOnFirstSync =
          !local.settings.onboarded || Boolean(meta.wizardPendingFirstSync);
        const decisionInput = {
          hasLocalWorkData,
          hasLocalJobs,
          ignoreLocalJobsOnFirstSync,
          hasRemote: remote !== null,
          localChangedAt: meta.localChangedAt,
          localWorkChangedAt: meta.localWorkChangedAt ?? null,
          lastSyncedAt: meta.lastSyncedAt,
          remoteUpdatedAt: remote?.updatedAt ?? null,
        };
        const decision = decideSync(decisionInput);
        if (decision === "conflict" && import.meta.env.DEV) {
          console.debug("[cloud] sync conflict", explainSyncDecision(decisionInput));
        }

        if (decision === "conflict") {
          if (workEqual) {
            quietRebaseline();
            return;
          }
          setState({ status: "conflict", pending: true, message: null });
          return;
        }
        if (decision === "restore" && remote) applyRemote(remote);
        if (epoch !== syncEpoch || signal.aborted) return;
        if (decision === "push") {
          if (remote && remote.token === null) throw new Error(t("error.sync"));
          written = await push(
            local,
            { local: changedAtStart, work: workChangedAtStart },
            () => epoch === syncEpoch,
            remote?.token ?? null,
            remote?.rev ?? null,
            signal,
          );
        }
        if (epoch !== syncEpoch || signal.aborted) return;
        const changedDuringSync =
          decision !== "restore" &&
          ((meta.localChangedAt !== null && meta.localChangedAt !== changedAtStart) ||
            ((meta.localWorkChangedAt ?? null) !== null &&
              (meta.localWorkChangedAt ?? null) !== workChangedAtStart));
        setState({
          status: "synced",
          pending: changedDuringSync,
          message: null,
          lastSyncedAt: meta.lastSyncedAt,
        });
      })(),
    );
    staleWriteRetries = 0;
  } catch (error) {
    if (error instanceof CasStaleError) abandonAfterStaleWrite(epoch);
    else if (error instanceof VaultLockedError) {
      if (epoch === syncEpoch) {
        clearSyncWatchdog();
        syncing = false;
        syncEpoch += 1;
        setState({ status: "locked", vaultUnlocked: false, message: null });
      }
    } else if (error instanceof ConsentRevokedError || error instanceof StaleSyncError) {
      if (epoch === syncEpoch) {
        clearSyncWatchdog();
        syncing = false;
        syncEpoch += 1;
      }
    } else abandonSyncEpoch(epoch, error);
  } finally {
    if (epoch === syncEpoch) {
      clearSyncWatchdog();
      syncing = false;
    }
  }
  if (written && stillOwner(snap)) void snapshotWrittenBackup(written, "auto_daily");
  // Local edits during sync left pending=true without a timer — push after debounce.
  if (state.pending && state.status === "synced" && userId && !applyingRemote) {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => {
      if (isOffline()) {
        setState({ status: "offline", pending: true });
        return;
      }
      void autoSync();
    }, 2500);
  }
}

/** Debouncedes automatisches Cloud-Backup mit Offline-Queue. */
function scheduleBackup(data: AppData) {
  // Remote restore must not look like a local edit (would re-enter autoSync).
  if (applyingRemote) return;
  const now = Date.now();
  const fp = workFingerprint(data);
  const prevFp = meta.localWorkFingerprint ?? null;
  const patch: Partial<SyncMeta> = {
    localChangedAt: now,
    localWorkFingerprint: fp,
  };
  // Only bump work mark when shifts/jobs fingerprint actually changes.
  // Null prevFp is seeded without bump (initCloudSync / post-sync seed).
  if (prevFp !== null && prevFp !== fp) {
    patch.localWorkChangedAt = now;
  }
  saveMeta(patch);
  if (!userId || !data.settings.autoBackup) return;
  if (isE2EEnforced() && effectiveConsentStatus() !== "granted") return;
  if (state.status === "conflict" || state.status === "locked") {
    setState({ pending: true });
    return;
  }
  // Mid-sync local edits: stamp change + pending, but do not stack another timer.
  if (state.status === "syncing") {
    setState({ pending: true });
    return;
  }
  if (timeout) clearTimeout(timeout);
  timeout = setTimeout(() => {
    if (isOffline()) {
      setState({ status: "offline", pending: true });
      return;
    }
    // Kein blindes Überschreiben: der Abgleich prüft zuerst den Cloud-Stand
    // (updated_at) und meldet einen Konflikt, statt fremde Änderungen zu verlieren.
    void autoSync();
  }, 2500);
}

/** Wartende Änderung erneut senden (nach Offline-Phase oder Fehler). */
export function retryPending(): void {
  if (!userId || !state.pending || state.status === "conflict" || state.status === "locked") return;
  void autoSync();
}

/** Metadaten an das aktuell angemeldete Konto binden. */
function adoptUser(id: string) {
  const local = getData();
  // Jobs alone are not local work — only shifts invent a change mark on account bind.
  const hasLocalWorkData = local.shifts.length > 0;
  const next = metaForUser(meta, id, hasLocalWorkData);
  if (next === meta) return;

  meta = next;
  saveMeta({});
  setState({
    lastSyncedAt: meta.lastSyncedAt,
    consentStatus: effectiveConsentStatus(),
    vaultId: meta.vaultId ?? null,
  });
}

/** Geplante/laufende Abgleiche verwerfen (Konto- oder Scope-Wechsel). */
function cancelPendingSync(): void {
  if (timeout) clearTimeout(timeout);
  timeout = null;
  staleWriteRetries = 0;
  clearSyncWatchdog();
  abortInFlightRequests();
  syncing = false;
  syncEpoch += 1;
}

/** Sync-Metadaten des aktiven Store-Scopes laden (nach jedem Scope-Wechsel). */
function loadMetaForActiveScope(): void {
  metaKey = metaKeyFor(getActiveScope());
  meta = loadMeta();
  // Seed work fingerprint once so settings-only writes after upgrade do not
  // look like first-ever work changes.
  if (meta.localWorkFingerprint == null) {
    meta = { ...meta, localWorkFingerprint: workFingerprint(getData()) };
    saveMeta({});
  }
}

/**
 * Store + Sync-Metadaten gemeinsam auf einen Namensraum umschalten – immer
 * BEVOR ein autoSync für das neue Konto laufen kann. Der bisherige Scope bleibt
 * gespeichert (nichts wird gelöscht), ist aber nicht mehr im Speicher.
 */
function switchLocalScope(scope: StorageScope): void {
  const changed = activateScope(scope);
  if (!changed && metaKey === metaKeyFor(scope)) return;
  scopeEpoch += 1;
  pendingWrite = null; // R6: ein unklarer Schreibversuch gehört nur zum bisherigen Scope
  clearVaultMemoryAndKeyStore();
  cancelPendingSync();
  loadMetaForActiveScope();
  setState({
    status: "idle",
    pending: false,
    message: null,
    lastSyncedAt: meta.lastSyncedAt,
    consentStatus: effectiveConsentStatus(),
    vaultUnlocked: false,
    vaultId: meta.vaultId ?? null,
    pendingPlaintextMigration: false,
    cloudVault: "unknown",
  });
}

/**
 * Lokale Namensräume löschen, ohne die Cloud zu berühren. Laufende Abgleiche werden abgebrochen,
 * Schlüssel und Sync-Metadaten verworfen: das Gerät steht danach da wie neu angemeldet. Ohne
 * erneutes Entsperren wird nichts übertragen, der leere Stand kann die Cloud-Kopie also nicht
 * überschreiben.
 */
export function wipeLocalScopes(scopes: readonly StorageScope[]): void {
  scopeEpoch += 1;
  pendingWrite = null;
  clearVaultMemoryAndKeyStore();
  cancelPendingSync();
  clearLocalScopes(scopes);
  loadMetaForActiveScope();
  saveMeta({ userId: getActiveScopeOwner() });
  setState({
    status: "idle",
    pending: false,
    message: null,
    lastSyncedAt: null,
    consentStatus: effectiveConsentStatus(),
    vaultId: null,
  });
}

/**
 * Auth-Event ohne Session (nicht nur SIGNED_OUT): Konto-Bindung konsistent
 * lösen – wie beim Logout per switchLocalScope (Epoch-Bump, Timer/laufende
 * Abgleiche abbrechen). Ausnahme INITIAL_SESSION: auth-js meldet dort auch bei
 * Netzfehlern (offline, Refresh nicht möglich) null – dann bleibt der
 * Namensraum wie beim getSession-Fehlerpfad erhalten, laufende Abgleiche des
 * bisherigen Kontos werden aber ebenfalls ungültig.
 */
function releaseSession(event: string): void {
  const hadUser = userId !== null;
  userId = null;
  if (event !== "INITIAL_SESSION" && getActiveScope().kind === "user") {
    leaveAccountScope();
  } else if (hadUser) {
    scopeEpoch += 1;
    pendingWrite = null; // R6: ein unklarer Schreibversuch gehört nur zum bisherigen Scope
    clearVaultMemoryAndKeyStore();
    cancelPendingSync();
  }
}

/** Nach Logout: Kontodaten aus dem Speicher nehmen, Gast-Namensraum laden. */
export function leaveAccountScope(): void {
  if (getActiveScope().kind !== "user") return;
  switchLocalScope(GUEST_SCOPE);
}

/**
 * Abmelden mit Ergebnisprüfung. Nur wenn Supabase die Abmeldung bestätigt,
 * wird der Konto-Namensraum verlassen (Daten bleiben für dieses Konto auf dem
 * Gerät gespeichert, sind aber nicht mehr geladen). Bei Fehler bleibt die
 * Session – und damit der Konto-Namensraum – unverändert.
 */
export async function performSignOut(): Promise<{
  ok: boolean;
  error: unknown;
  /** Server-Abmeldung fehlgeschlagen, lokale Session aber entfernt. */
  localOnly?: boolean;
}> {
  let signOutError: unknown = null;
  try {
    const { error } = await supabase.auth.signOut();
    signOutError = error ?? null;
  } catch (error) {
    signOutError = error;
  }
  if (signOutError) {
    // auth-js entfernt die lokale Session auch bei Netzfehlern (und feuert
    // SIGNED_OUT). Maßgeblich ist daher der tatsächliche Session-Stand.
    let stillSignedIn = true;
    try {
      const { data } = await supabase.auth.getSession();
      stillSignedIn = Boolean(data.session);
    } catch {
      stillSignedIn = true;
    }
    if (stillSignedIn) return { ok: false, error: signOutError };
    userId = null;
    leaveAccountScope();
    setState({ signedIn: false });
    return { ok: true, error: signOutError, localOnly: true };
  }
  leaveAccountScope();
  return { ok: true, error: null };
}

/**
 * Testmodus betreten (nur ohne Anmeldung): eigener Namensraum `demo`.
 * Liefert false, wenn ein Konto angemeldet ist.
 */
export function enterTestModeScope(): boolean {
  if (userId !== null) return false;
  switchLocalScope(DEMO_SCOPE);
  return true;
}

/**
 * Nach explizitem Import (Legacy-/Testdaten → Konto): Baseline verwerfen und
 * lokale Arbeit als geändert markieren. `decideSync` entscheidet dann wie immer:
 * kein Cloud-Stand → push; Cloud-Stand vorhanden → Konflikt (bzw. stiller
 * Re-Baseline bei identischer Arbeit). Ein bestehendes Backup wird so nie still
 * überschrieben.
 */
export function markExplicitImportForSync(): void {
  if (!ownsLoadedData()) throw new Error(t("error.accountMismatch"));
  cancelPendingSync();
  const now = Date.now();
  saveMeta({
    userId,
    lastSyncedAt: null,
    remoteSeenAt: null,
    localChangedAt: now,
    localWorkChangedAt: now,
    localWorkFingerprint: workFingerprint(getData()),
    wizardPendingFirstSync: false,
  });
  setState({ status: "idle", pending: true, message: null, lastSyncedAt: null });
  void autoSync();
}

/** Liegen lokale, noch nicht gesicherte Änderungen im aktiven Konto-Scope vor? */
export function hasUnsyncedLocalChanges(): boolean {
  return (
    meta.lastSyncedAt == null || meta.localChangedAt != null || meta.localWorkChangedAt != null
  );
}

/** OAuth-Rückkehr: Marker verbrauchen; aus dem Testmodus → Import nur anbieten. */
function consumeOAuthPending(id: string): void {
  const marker = readOAuthPending();
  clearOAuthPending();
  if (marker?.from === "demo") flagDemoImportOffer(id);
}

/**
 * Upgrade-Schutz: War das Gerät vor der Namensraum-Umstellung per PIN gesperrt
 * und belegen die alten Sync-Metadaten genau dieses Konto, wird nur die
 * Gerätesperre (nicht die Daten!) in den Konto-Namensraum übernommen.
 */
function seedDeviceLockFromLegacy(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const rawMeta = window.localStorage.getItem(LEGACY_KEYS.syncMeta);
    const legacyOwner = rawMeta ? (JSON.parse(rawMeta) as { userId?: unknown }).userId : null;
    if (legacyOwner !== id) return;
    const legacy = readStoredData(LEGACY_KEYS.data);
    if (legacy) seedDeviceLock(legacy.settings);
  } catch {
    /* ignore */
  }
}

/** Session bestätigt: in den Namensraum dieses Kontos wechseln. */
function bindSession(id: string): void {
  userId = id;
  if (getActiveScope().kind !== "user") {
    // Wizard-Fortschritt (nur Schritt/Arbeitsart) über den OAuth-Redirect retten.
    const marker = readOAuthPending();
    if (marker) {
      handoffOnboardingDraft(marker.from === "demo" ? DEMO_SCOPE : GUEST_SCOPE, userScope(id));
    }
  }
  switchLocalScope(userScope(id));
  seedDeviceLockFromLegacy(id);
}

let initialized = false;

export function initCloudSync() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  loadMetaForActiveScope();
  // Gleiches Konto nach Neuladen: adoptUser meldet dann nichts mehr.
  setState({
    lastSyncedAt: meta.lastSyncedAt,
    consentStatus: effectiveConsentStatus(),
    vaultId: meta.vaultId ?? null,
  });

  onDataChange((data) => scheduleBackup(data));

  window.addEventListener("online", () => {
    if (state.status === "offline" || state.pending) retryPending();
  });
  window.addEventListener("offline", () => {
    if (state.pending) setState({ status: "offline" });
  });

  // Missing VITE_SUPABASE_* makes the lazy client throw on first property
  // access. Must not escape: callers (root ready-gate) would never set ready.
  /** Coalesce getSession + SIGNED_IN so init does not stack two autoSyncs. */
  let initSyncQueued = false;
  function requestInitSync() {
    if (syncing || initSyncQueued) {
      if (syncing) setState({ pending: true });
      return;
    }
    initSyncQueued = true;
    void (async () => {
      await adoptServerConsent();
      await autoSync();
    })().finally(() => {
      initSyncQueued = false;
    });
  }

  try {
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (data.session) {
          bindSession(data.session.user.id);
          exitLocalDemoMode();
          adoptUser(data.session.user.id);
          consumeOAuthPending(data.session.user.id);
          setState({ signedIn: true });
          requestInitSync();
        } else if (!error) {
          // Verifiziert keine Session (abgelaufen / OAuth abgebrochen): Kontodaten
          // nicht weiter anzeigen. Bei Fehler (z. B. offline) bleibt der Scope.
          clearOAuthPending();
          if (userId === null) leaveAccountScope();
        }
      })
      .catch((error: unknown) => {
        console.error("[cloud] getSession failed; cloud sync disabled", error);
      });

    supabase.auth.onAuthStateChange((event, session) => {
      const nextId = session?.user.id ?? null;
      if (nextId) bindSession(nextId);
      else {
        // Wie SIGNED_OUT: keinen Init-Abgleich des alten Kontos mehr koaleszieren.
        initSyncQueued = false;
        releaseSession(event);
      }
      setState({ signedIn: userId !== null });
      if (event === "SIGNED_IN" && userId) {
        exitLocalDemoMode();
        adoptUser(userId);
        consumeOAuthPending(userId);
        requestInitSync();
      }
      if (event === "SIGNED_OUT") {
        // Geplanten Push abbrechen: er würde sonst ohne Konto laufen bzw.
        // nach einem Kontowechsel in den falschen Cloud-Stand schreiben.
        initSyncQueued = false;
        clearVaultMemoryAndKeyStore();
        // Kontodaten aus dem Speicher nehmen (bleiben für dieses Konto gespeichert);
        // switchLocalScope bricht dabei Timer/laufende Abgleiche ab (Epoch-Bump).
        if (getActiveScope().kind === "user") leaveAccountScope();
        else cancelPendingSync();
        setState({
          status: "idle",
          pending: false,
          message: null,
          lastSyncedAt: null,
          vaultUnlocked: false,
          vaultId: null,
          pendingPlaintextMigration: false,
          cloudVault: "unknown",
        });
      }
    });
  } catch (error) {
    console.error("[cloud] Supabase auth unavailable; cloud sync disabled", error);
  }
}
