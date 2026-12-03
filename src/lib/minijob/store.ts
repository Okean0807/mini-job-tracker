import { useSyncExternalStore } from "react";

import { LANGUAGES, detectLanguage } from "@/lib/i18n/core";

import { normalizeDashboard } from "./dashboard";
import { mergeAppData, stableEqual } from "./cross-tab-merge";
import { isPlainRecord } from "./payload";
import {
  SICK_RULE_CONTINUOUS,
  sanitizeLapsedMonths,
  sanitizeSickConfirmations,
  withCurrentSickConfirmations,
} from "./sick-confirmation";
import { isValidPin, withConsistentPinSettings } from "./pin";
import { KNOWN_LEGAL_MONTHLY_LIMITS, minimumWageFor } from "./legal";
import {
  GUEST_SCOPE,
  ownerOfScope,
  persistScopePointer,
  readScopePointer,
  sameScope,
  scopedKey,
  type StorageScope,
} from "./storage-scope";
import { applyAppearance } from "./theme";
import {
  ensureCustomTasksFromShifts,
  ensureWorkCodesFromShifts,
  isBuiltinWorkCode,
  learnSavedValuesFromShift,
  normalizeCatalogText,
  normalizeTaskCompare,
  normalizeWorkCode,
} from "./catalog";
import {
  clearObjectIdFromShifts,
  ensureObjectsFromShifts,
  linkShiftToObject,
  upsertObjectFromShiftAddress,
} from "./work-objects";
import {
  DEFAULT_NOTIFICATIONS,
  DEFAULT_SETTINGS,
  DEFAULT_SUPPLEMENTS,
  JOB_COLORS,
  type AppData,
  type Customer,
  type Goal,
  type Job,
  type Order,
  type Payment,
  type Project,
  type RunningTimer,
  type Settings,
  type Shift,
  type WorkCodeDef,
  type WorkObject,
} from "./types";

/**
 * Basis-Schlüssel. Gespeichert wird immer pro Scope (`<base>:u:<userId>`,
 * `<base>:demo`, `<base>:guest`). Der alte globale Schlüssel ohne Suffix ist
 * Legacy und wird hier weder gelesen noch beschrieben (siehe storage-scope.ts).
 */
export const STORAGE_KEY_BASE = "minijob-tracker-v1";

/* ---------- Aktiver Namensraum (Konto / Testmodus / Gast) ---------- */

let activeScope: StorageScope = GUEST_SCOPE;
const scopeListeners = new Set<(scope: StorageScope) => void>();

export function getActiveScope(): StorageScope {
  return activeScope;
}

/** Besitzer (Supabase user.id) der aktuell geladenen Daten; null = Gast/Testmodus. */
export function getActiveScopeOwner(): string | null {
  return ownerOfScope(activeScope);
}

export function onScopeChange(listener: (scope: StorageScope) => void): () => void {
  scopeListeners.add(listener);
  return () => {
    scopeListeners.delete(listener);
  };
}

let scopeGeneration = 0;

/**
 * Zähler für Namensraum-Wechsel. Async-Schreibpfade (Datei lesen, WebAuthn …)
 * halten ihn vor dem await fest und schreiben danach nur, wenn
 * `isScopeCurrent(snapshot)` – sonst landete der Wert im falschen Konto.
 */
export function getScopeGeneration(): number {
  return scopeGeneration;
}

export function isScopeCurrent(generation: number): boolean {
  return generation === scopeGeneration;
}

function setActiveScopeInternal(scope: StorageScope): void {
  scopeGeneration += 1;
  activeScope = scope;
  persistScopePointer(scope);
  scopeListeners.forEach((l) => l(scope));
}

export function dataStorageKey(scope: StorageScope = getActiveScope()): string {
  return scopedKey(STORAGE_KEY_BASE, scope);
}

export const EMPTY_DATA: AppData = {
  shifts: [],
  jobs: [],
  customers: [],
  projects: [],
  payments: [],
  goals: [],
  orders: [],
  objects: [],
  settings: DEFAULT_SETTINGS,
  timer: null,
};

/**
 * B6-1: Standard-Stundenlohn für einen NEUEN Datenstand = gesetzlicher Mindestlohn
 * zum Stichtag (z. B. ab 01.01.2027 14,60 €). Bestehende, gespeicherte Sätze werden
 * nie automatisch verändert – diese Funktion wird nur beim Erststart verwendet.
 */
export function initialDefaultRate(date: string): number {
  try {
    return minimumWageFor(date);
  } catch {
    return DEFAULT_SETTINGS.defaultRate;
  }
}

function freshData(language: Settings["language"]): AppData {
  return {
    ...EMPTY_DATA,
    settings: { ...EMPTY_DATA.settings, language, defaultRate: initialDefaultRate(todayIso()) },
  };
}

let state: AppData = EMPTY_DATA;
let loaded = false;
const listeners = new Set<() => void>();
let changeHook: ((data: AppData) => void) | null = null;

export function onDataChange(hook: ((data: AppData) => void) | null) {
  changeHook = hook;
}

function emit(sync = true) {
  listeners.forEach((l) => l());
  // Unter einem Grabstein (siehe `scopeTombstone`) wird nichts an den Sync übergeben.
  if (sync && changeHook && !scopeTombstone) changeHook(state);
}

/**
 * Fehlschlag beim lokalen Speichern (Quota voll, Privatmodus) darf nicht still
 * bleiben: sonst hält der Nutzer die Eingabe für gesichert und verliert sie
 * beim nächsten Neuladen.
 */
let persistFailed = false;
const persistListeners = new Set<(failed: boolean) => void>();

export function onPersistError(listener: (failed: boolean) => void) {
  persistListeners.add(listener);
  return () => persistListeners.delete(listener);
}

export function isPersistFailed(): boolean {
  return persistFailed;
}

function setPersistFailed(failed: boolean) {
  if (persistFailed === failed) return;
  persistFailed = failed;
  persistListeners.forEach((l) => l(failed));
}

/**
 * Phase 5.26 (R-1): Ein vorhandener, aber NICHT lesbarer Stand (kaputtes JSON, kein Objekt) wird beim Laden wie "leer"
 * behandelt; das nächste Speichern hätte ihn still überschrieben. Vor dem ersten Schreiben eines Schlüssels wird deshalb
 * einmal geprüft: ist der vorhandene Wert unlesbar, wird sein Originaltext unverändert in einen Nebenschlüssel gesichert
 * (`minijob-tracker-corrupt-v1:<scope>`, höchstens drei verschiedene Texte, wiederholtes Sichern desselben Textes ist
 * wirkungslos). Gelingt die Sicherung nicht (Speicher voll/blockiert), wird NICHT überschrieben: der Fehler wird wie jeder
 * andere Speicherfehler gemeldet (`isPersistFailed`), der unlesbare Wert bleibt unberührt. Kein neuer Speicher, keine
 * Änderung für lesbare oder fehlende Stände.
 */
export const CORRUPT_KEY_BASE = "minijob-tracker-corrupt-v1";
const MAX_PRESERVED_UNREADABLE = 3;

export interface PreservedUnreadable {
  /** Zeitpunkt der Sicherung (ms). */
  at: number;
  /** Originaltext des unlesbaren Wertes, unverändert. */
  raw: string;
}

/**
 * Text, den dieser Store zuletzt selbst in einen Datenschlüssel geschrieben hat. Steht beim nächsten Speichern noch genau
 * dieser Text dort, ist er lesbar und muss nicht erneut geparst werden. Jede Abweichung (anderer Tab, Erweiterung,
 * DevTools, abgebrochener Schreibvorgang) wird dagegen vor dem Überschreiben geprüft (Phase 5.26.3, Einschränkung L3).
 */
const lastWrittenRaw = new Map<string, string>();

function isReadableDocument(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) return false;
    normalize(parsed as Partial<AppData>);
    return true;
  } catch {
    return false;
  }
}

function readPreservedList(storageKey: string): PreservedUnreadable[] | null {
  const existing = window.localStorage.getItem(storageKey);
  if (!existing) return [];
  try {
    const parsed: unknown = JSON.parse(existing);
    if (!Array.isArray(parsed)) return null;
    const list: PreservedUnreadable[] = [];
    for (const entry of parsed) {
      if (
        isPlainRecord(entry) &&
        typeof entry["raw"] === "string" &&
        typeof entry["at"] === "number"
      ) {
        list.push({ at: entry["at"], raw: entry["raw"] });
      } else {
        return null;
      }
    }
    return list;
  } catch {
    return null;
  }
}

/** Gesicherte unlesbare Stände eines Scopes (nur Lesen; leer, wenn keine oder nicht lesbar). */
export function readPreservedUnreadable(scope: StorageScope): PreservedUnreadable[] {
  if (typeof window === "undefined") return [];
  try {
    return readPreservedList(scopedKey(CORRUPT_KEY_BASE, scope)) ?? [];
  } catch {
    return [];
  }
}

/** `true`, wenn der Originaltext danach gesichert ist (auch: war schon gesichert). Wirft bei Speicherfehlern. */
function preserveUnreadable(scope: StorageScope, raw: string): boolean {
  const storageKey = scopedKey(CORRUPT_KEY_BASE, scope);
  const list = readPreservedList(storageKey);
  // Eine selbst unlesbare Sicherungsliste wird nie überschrieben (sonst ginge der ältere Stand verloren).
  if (list === null) return false;
  if (list.some((entry) => entry.raw === raw)) return true;
  const next = [...list, { at: Date.now(), raw }];
  while (next.length > MAX_PRESERVED_UNREADABLE) next.shift();
  window.localStorage.setItem(storageKey, JSON.stringify(next));
  return true;
}

/** Vor jedem Schreiben eines Schlüssels: unlesbaren Bestand sichern. `false` = nicht überschreiben. */
function protectExistingValue(key: string, scope: StorageScope): boolean {
  const raw = window.localStorage.getItem(key);
  if (!raw) return true;
  if (lastWrittenRaw.get(key) === raw) return true; // unverändert seit unserem letzten Schreiben: lesbar, kein Parsen
  return isReadableDocument(raw) || preserveUnreadable(scope, raw);
}

/**
 * D-MT-1 (mehrere Tabs): "bekannter Stand" des Speicherschlüssels des aktiven Scopes – der Rohtext, den dieser Tab
 * zuletzt gelesen oder geschrieben hat (`null` = Schlüssel war leer), und der dazu passende Datenstand. Steht beim
 * Speichern etwas anderes im Schlüssel, hat ein anderer Tab geschrieben: dessen Änderungen werden dreiseitig
 * (base = `baseSnapshot`, ours = `state`, theirs = Speicher) übernommen statt überschrieben.
 */
let knownRaw: string | null = null;
let baseSnapshot: AppData = EMPTY_DATA;

/**
 * D-5 / D-19 („Wächter“ gegen veraltetes Lesen im anderen Tab): die letzte eigene Schreibung dieses Tabs – nur im Speicher,
 * nie persistiert. `prev` = der Stand, auf dem sie aufbaut (Basis für den Dreiseiten-Merge), `at` = monotone Uhr.
 */
interface OwnWrite {
  raw: string;
  at: number;
  prev: AppData;
  data: AppData;
}
let lastOwnWrite: OwnWrite | null = null;

/**
 * Fenster, in dem ein storage-Event als Folge einer veralteten Lesung des anderen Tabs gelten kann. Gemessen in Chromium
 * (docs/design/WEB_LOCKS_D5.md, 1.3): Sichtbarkeit einer Schreibung im anderen Prozess 0,3–4 ms (Maximum 4 ms bei 30
 * Messungen). 200 ms lässt mehr als das Zehnfache Spielraum für belastete Rechner und liegt weit unter menschlichen
 * Eingabeabständen, so dass bewusste Änderungen des anderen Tabs praktisch nie in das Fenster fallen.
 */
export const OWN_WRITE_GUARD_MS = 200;

function monotonicNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * D-MT-2 / D-4: "Grabstein". Wird der Datenschlüssel des aktiven BENUTZER-Scopes von außen gelöscht, nachdem dieser Tab ihn
 * schon kannte (z. B. Kontolöschung in einem anderen Tab), gilt das Konto lokal als gelöscht: Der Tab leert seinen Stand,
 * schreibt nicht mehr in den Schlüssel (kein Speicherfehler) und gibt nichts mehr an den Sync, bis der Scope wechselt
 * (`activateScope` auf einen anderen Scope) oder neu geladen wird. Guest/Demo: unverändert (Schlüssel wird neu angelegt).
 */
let scopeTombstone = false;

/** Nur lesend (BL-4 / T-19): steht dieser Tab unter dem Grabstein? Zustandswechsel melden sich über `emit` an die Store-Abonnenten. */
export function isScopeTombstoned(): boolean {
  return scopeTombstone;
}

function enterTombstone() {
  scopeTombstone = true;
  lastWrittenRaw.delete(dataStorageKey());
  state = freshData(state.settings.language ?? detectLanguage());
  knownRaw = null;
  baseSnapshot = state;
  lastOwnWrite = null;
  emit(false);
}

function readRawSafe(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Lesbarer, normalisierter Stand aus einem Rohtext; `null`, wenn unlesbar. */
function parseStoredRaw(raw: string): AppData | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) return null;
    return normalize(parsed as Partial<AppData>);
  } catch {
    return null;
  }
}

/** Bekannten Stand auf den aktuellen Speicherinhalt des aktiven Scopes setzen (`fallback` bei leer/unlesbar). */
function rememberStored(fallback: AppData) {
  const raw = readRawSafe(dataStorageKey());
  knownRaw = raw;
  baseSnapshot = (raw ? parseStoredRaw(raw) : null) ?? fallback;
  lastOwnWrite = null;
}

function persist() {
  if (typeof window === "undefined" || scopeTombstone) return;
  try {
    const key = dataStorageKey();
    const raw = window.localStorage.getItem(key);
    if (raw === null && knownRaw !== null && getActiveScope().kind === "user") {
      enterTombstone(); // Schlüssel von außen gelöscht: nichts wiederherstellen
      return;
    }
    // D-5: Basis der folgenden Schreibung – der Stand, auf den `state` aufbaut (bei einem Merge der fremde Stand).
    let writeBase = baseSnapshot;
    if (raw !== null && raw !== knownRaw) {
      // Ein anderer Tab hat geschrieben: dessen Änderungen übernehmen. Wirft das Zusammenführen, bleibt `state` unberührt.
      const theirs = parseStoredRaw(raw);
      // D-9 (a): nach dem Merge Bestätigungen prüfen (ohne `previous`, sonst greift die Kurzschluss-Prüfung).
      if (theirs) {
        state = withCurrentSickConfirmations(mergeAppData(baseSnapshot, state, theirs));
        writeBase = theirs;
      }
    }
    if (!protectExistingValue(key, getActiveScope())) {
      setPersistFailed(true);
      return;
    }
    const serialized = JSON.stringify(state);
    window.localStorage.setItem(key, serialized);
    lastWrittenRaw.set(key, serialized);
    knownRaw = serialized;
    baseSnapshot = state;
    lastOwnWrite = { raw: serialized, at: monotonicNow(), prev: writeBase, data: state };
    setPersistFailed(false);
  } catch {
    /* Speicher voll oder blockiert – sichtbar melden statt still verwerfen */
    setPersistFailed(true);
  }
}

function commit(next: AppData, sync = true) {
  // DECISIONS R3 Punkt 4: nach jeder Datenänderung/jedem Import prüfen, ob die
  // O-2-Bestätigungen noch aktuell sind (sonst verwerfen → erneut anbieten).
  state = withCurrentSickConfirmations(next, state);
  persist();
  emit(sync);
}

/** Alte Datenstände (v1) auf das neue Modell heben. */
export function normalize(input: Partial<AppData>): AppData {
  const raw = input as Partial<AppData> & { settings?: Record<string, unknown> };
  const legacyTheme = raw.settings?.["theme"];
  let settings: Settings = {
    ...DEFAULT_SETTINGS,
    ...(raw.settings as Partial<Settings> | undefined),
    supplements: {
      ...DEFAULT_SUPPLEMENTS,
      ...((raw.settings as Partial<Settings> | undefined)?.supplements ?? {}),
    },
    notifications: {
      ...DEFAULT_NOTIFICATIONS,
      ...((raw.settings as Partial<Settings> | undefined)?.notifications ?? {}),
    },
    dashboard: normalizeDashboard((raw.settings as Partial<Settings> | undefined)?.dashboard),
  };
  if (!raw.settings?.["themeMode"] && (legacyTheme === "dark" || legacyTheme === "light")) {
    settings.themeMode = legacyTheme;
  }
  // Bestandsdaten ohne "limitAuto": Nur wenn die gespeicherte Monatsgrenze einem
  // bekannten gesetzlichen Wert entspricht, gilt sie als nicht bewusst angepasst und
  // wird künftig stichtagsbezogen aus der Rechtsschicht abgeleitet.
  if (raw.settings && (raw.settings as Record<string, unknown>)["limitAuto"] === undefined) {
    settings.limitAuto = KNOWN_LEGAL_MONTHLY_LIMITS.includes(settings.monthlyLimit);
  }
  if (!LANGUAGES.some((l) => l.code === settings.language)) {
    settings.language = detectLanguage();
  }
  // pinEnabled ohne gültige PIN wäre nur UI-Kosmetik (Root sperrt nicht).
  settings = withConsistentPinSettings(settings);
  if (Array.isArray(settings.customTasks)) {
    settings.customTasks = settings.customTasks.filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
  }
  // O-2-Bestätigungen: Typprüfung (Backup-Import/Sync, QA P3-R3-144-d).
  if (settings.sickContinuousConfirmations !== undefined) {
    const confirmations = sanitizeSickConfirmations(settings.sickContinuousConfirmations);
    if (confirmations.length) settings.sickContinuousConfirmations = confirmations;
    else delete settings.sickContinuousConfirmations;
  }
  if (settings.sickConfirmationsLapsed !== undefined) {
    const lapsed = sanitizeLapsedMonths(settings.sickConfirmationsLapsed);
    if (lapsed.length) settings.sickConfirmationsLapsed = lapsed;
    else delete settings.sickConfirmationsLapsed;
  }
  if (Array.isArray(settings.workCodes)) {
    settings.workCodes = settings.workCodes.filter((item): item is WorkCodeDef =>
      Boolean(
        item &&
        typeof item === "object" &&
        typeof (item as { code?: unknown }).code === "string" &&
        typeof (item as { label?: unknown }).label === "string",
      ),
    );
  }
  // Drop null/primitive/"array" holes so property access (s.kind, j.rate) never
  // throws — a throw in loadFromStorage would wipe local data via its catch.
  const shiftRows = (Array.isArray(raw.shifts) ? raw.shifts : []).filter(isPlainRecord);
  const jobRows = (Array.isArray(raw.jobs) ? raw.jobs : []).filter(isPlainRecord);
  const customerRows = (Array.isArray(raw.customers) ? raw.customers : []).filter(isPlainRecord);
  const projectRows = (Array.isArray(raw.projects) ? raw.projects : []).filter(isPlainRecord);
  const paymentRows = (Array.isArray(raw.payments) ? raw.payments : []).filter(isPlainRecord);
  const goalRows = (Array.isArray(raw.goals) ? raw.goals : []).filter(isPlainRecord);
  const orderRows = (Array.isArray(raw.orders) ? raw.orders : []).filter(isPlainRecord);
  const objectRows = (Array.isArray(raw.objects) ? raw.objects : []).filter(isPlainRecord);

  return withCurrentSickConfirmations({
    shifts: shiftRows.map((s) => normalizeShiftRow(s as unknown as Record<string, unknown>)),
    // Kompatibilität: Ein gespeicherter Job-Satz 0 stammte bisher aus einem leeren
    // Formularfeld und wurde in der Lohnauflösung schon immer als "nicht gesetzt"
    // behandelt. Er wird daher auf undefined gehoben. Schicht-Sätze bleiben unverändert,
    // weil dort 0 bereits als 0 EUR/h verrechnet wurde.
    jobs: jobRows.map((j) => {
      const job = j as unknown as Job;
      if (job.rate !== 0) return job;
      const { rate: _legacyZero, ...rest } = job;
      return rest as Job;
    }),
    customers: customerRows as unknown as Customer[],
    projects: projectRows as unknown as Project[],
    payments: paymentRows as unknown as Payment[],
    goals: goalRows as unknown as Goal[],
    orders: orderRows as unknown as Order[],
    objects: objectRows as unknown as WorkObject[],
    settings,
    timer: raw.timer ?? null,
  });
}

function normalizeShiftRow(row: Record<string, unknown>): Shift {
  const shift: Shift = {
    ...(row as unknown as Shift),
    kind: (row as { kind?: Shift["kind"] }).kind ?? "arbeit",
    breakMinutes: (row as { breakMinutes?: number }).breakMinutes ?? 0,
  };
  // Herkunftsmerkmal nur mit bekanntem Wert und nur an Krankheitstagen
  // (DECISIONS R3 Punkt 1; Import-Typprüfung).
  if (
    shift.sickRule !== undefined &&
    (shift.sickRule !== SICK_RULE_CONTINUOUS || shift.kind !== "krank")
  ) {
    delete shift.sickRule;
  }
  return shift;
}

/** Liest und normalisiert den gespeicherten Stand eines Scopes (null = nichts/ungültig). */
export function readStoredData(key: string): AppData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return normalize(JSON.parse(raw) as Partial<AppData>);
  } catch {
    return null;
  }
}

export function readScopeData(scope: StorageScope): AppData | null {
  return readStoredData(dataStorageKey(scope));
}

/** Enthält der Stand echte Nutzerdaten (nicht nur Standard-Einstellungen)? */
export function hasMeaningfulData(data: AppData | null | undefined): boolean {
  if (!data) return false;
  return (
    data.shifts.length > 0 ||
    data.jobs.length > 0 ||
    data.orders.length > 0 ||
    data.customers.length > 0 ||
    data.projects.length > 0 ||
    data.payments.length > 0 ||
    data.goals.length > 0 ||
    data.objects.length > 0 ||
    data.timer != null ||
    data.settings.onboarded === true
  );
}

/**
 * Stand für einen Scope laden (ohne Sync auszulösen). Unbekannter Scope →
 * frischer Stand; nur die UI-Sprache wird aus dem bisherigen Stand übernommen
 * (keine Nutzerdaten, kein onboarded/wizardCompletedAt, kein PIN).
 */
function loadScopeState(
  scope: StorageScope,
  languageSeed: Settings["language"],
): { data: AppData; filled: boolean } {
  const stored = readScopeData(scope);
  if (stored) {
    // Legacy: fehlende Objekte aus Schicht-Adressen nachziehen (nur ADD/Fill, keine Shift-Mutation)
    const objects = ensureObjectsFromShifts(stored.objects, stored.shifts, {
      newId,
      now: todayIso(),
    });
    // Kataloge (Leistungsarten/Tätigkeiten) ADD-only aus Schichten nachziehen –
    // im Stand dieses Scopes (settings), kein eigener Storage-Key.
    const next = withEnsuredCatalogs(objects !== stored.objects ? { ...stored, objects } : stored);
    return next !== stored ? { data: next, filled: true } : { data: stored, filled: false };
  }
  return {
    data: freshData(languageSeed),
    filled: false,
  };
}

export function loadFromStorage() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  scopeTombstone = false;
  // Start im zuletzt aktiven Scope; Auth bestätigt/korrigiert ihn danach (cloud.ts).
  const scope = readScopePointer();
  setActiveScopeInternal(scope);
  ensureStorageListener();
  const stored = readScopeData(scope);
  if (stored) {
    const next = loadScopeState(scope, stored.settings.language);
    state = next.data;
    rememberStored(stored);
    if (next.filled) persist();
    emit(false);
    return;
  }
  // Erststart: Sprache aus dem Browser übernehmen (später manuell änderbar)
  state = freshData(detectLanguage());
  rememberStored(state);
  emit(false);
}

/**
 * Namensraum wechseln (Login, Logout, Kontowechsel, Testmodus).
 *
 * Ersetzt die In-Memory-Daten vollständig durch den Stand des Ziel-Scopes,
 * ohne `onDataChange` auszulösen (kein Sync, kein Überschreiben). Der bisherige
 * Scope bleibt unverändert gespeichert. Liefert false, wenn der Scope schon aktiv war.
 */
export function activateScope(scope: StorageScope): boolean {
  if (loaded && sameScope(scope, getActiveScope())) return false;
  loaded = true;
  scopeTombstone = false;
  // Gemerkten Text des verlassenen Namensraums freigeben (noch ist `activeScope` der alte): Kontodaten sollen nach
  // Logout, Kontowechsel oder Löschung nicht im Arbeitsspeicher bleiben. Beim Wiedereintritt wird der gespeicherte Text
  // beim ersten Speichern einmal neu geprüft.
  lastWrittenRaw.delete(dataStorageKey());
  const languageSeed = state.settings.language ?? detectLanguage();
  const next = loadScopeState(scope, languageSeed);
  state = next.data;
  setActiveScopeInternal(scope);
  ensureStorageListener();
  rememberStored(state);
  if (next.filled) persist();
  emit(false);
  try {
    applyAppearance(state.settings);
  } catch {
    /* DOM nicht verfügbar */
  }
  return true;
}

/**
 * D-19 „Wächter“: Bedingungen (a) `oldValue` ist unsere letzte Schreibung (der andere Tab hat genau sie überschrieben),
 * (b) höchstens OWN_WRITE_GUARD_MS her, (c) `theirs` enthält unsere Änderung nicht (der Merge ergibt etwas anderes als
 * `theirs`). Liefert den gemergten Stand oder `null` (dann gilt das bisherige Verhalten).
 */
function rescueOwnWrite(oldValue: string | null, theirs: AppData): AppData | null {
  const own = lastOwnWrite;
  if (!own || oldValue !== own.raw) return null;
  if (monotonicNow() - own.at > OWN_WRITE_GUARD_MS) return null;
  try {
    const merged = withCurrentSickConfirmations(mergeAppData(own.prev, own.data, theirs));
    return stableEqual(merged, theirs) ? null : merged;
  } catch {
    return null;
  }
}

/**
 * D-MT-1: Änderung eines anderen Tabs am Datenschlüssel des aktiven Scopes übernehmen, ohne Neuladen. Das Event kommt
 * nie im schreibenden Tab an (und dort wäre `newValue === knownRaw`). Unlesbare Werte ändern nichts; ein gelöschter Schlüssel eines Benutzer-Scopes setzt den Grabstein.
 * Hat dieser Tab ungeschriebene Änderungen, werden sie mit dem fremden Stand zusammengeführt, geschrieben und synchronisiert.
 */
function onStorageEvent(event: StorageEvent) {
  if (event.key !== dataStorageKey()) return;
  if (event.storageArea && event.storageArea !== window.localStorage) return;
  if (scopeTombstone) return;
  const raw = event.newValue;
  if (raw === null) {
    if (knownRaw !== null && getActiveScope().kind === "user") enterTombstone();
    return;
  }
  if (raw === knownRaw) return;
  const theirs = parseStoredRaw(raw);
  if (!theirs) return;
  // Ohne ungeschriebene Änderungen (state == baseSnapshot, Schlüsselreihenfolge egal) gibt es nichts zu mergen und nichts
  // zu schreiben: den Stand des anderen Tabs übernehmen. Das verhindert gegenseitiges Überschreiben im Kreis.
  if (stableEqual(state, baseSnapshot)) {
    // D-5 / D-19: Hat der andere Tab unsere letzte Schreibung veraltet gelesen und überschrieben, fehlt sie in `theirs`.
    // Dann wird sie wieder hineingemergt (Basis = Stand vor unserer Schreibung) statt verworfen.
    const rescued = rescueOwnWrite(event.oldValue, theirs);
    if (rescued) {
      state = rescued;
      knownRaw = raw;
      baseSnapshot = theirs;
      persist(); // schreibt den gemergten Stand; `theirs` enthält danach alles → beim anderen Tab kein Rettungsfall (kein Ping-Pong)
      emit(true);
      return;
    }
    state = theirs;
    knownRaw = raw;
    baseSnapshot = theirs;
    emit(false); // kein Sync: den hat der schreibende Tab bereits ausgelöst
    return;
  }
  let merged: AppData;
  try {
    // D-9 (a): wie in persist() – gemergte Bestätigungen gegen die gemergten Einträge prüfen.
    merged = withCurrentSickConfirmations(mergeAppData(baseSnapshot, state, theirs));
  } catch {
    return;
  }
  state = merged;
  knownRaw = raw;
  baseSnapshot = theirs;
  persist();
  emit(true);
}

let storageListenerRegistered = false;

function ensureStorageListener() {
  if (storageListenerRegistered || typeof window === "undefined") return;
  storageListenerRegistered = true;
  window.addEventListener("storage", onStorageEvent);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppData(): AppData {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY_DATA,
  );
}

export function getData(): AppData {
  return state;
}

/** Kataloge ADD-only aus Schichten nachziehen — analog ensureObjectsFromShifts. */
function withEnsuredCatalogs(data: AppData): AppData {
  const prevCodes = data.settings.workCodes ?? [];
  const prevTasks = data.settings.customTasks ?? [];
  const workCodes = ensureWorkCodesFromShifts(prevCodes, data.shifts);
  const customTasks = ensureCustomTasksFromShifts(prevTasks, data.shifts);
  if (workCodes === prevCodes && customTasks === prevTasks) return data;
  return {
    ...data,
    settings: {
      ...data.settings,
      ...(workCodes !== prevCodes ? { workCodes } : {}),
      ...(customTasks !== prevTasks ? { customTasks } : {}),
    },
  };
}

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Adresse aus Schicht lernen und objectId setzen; Objekte-Liste ggf. erweitern. */
function learnObjectsFromShift(
  shift: Shift,
  objects: WorkObject[],
): { shift: Shift; objects: WorkObject[] } {
  // Verweist der Eintrag auf eine objectId, die im Katalog nicht (mehr) existiert, bleiben ID und
  // Adress-Schnappschuss des Eintrags unverändert: kein Ersatzobjekt, keine stille Neuverknüpfung.
  // Nur eine ausdrückliche Auswahl im Editor setzt eine andere ID. Einträge mit gültiger oder ohne
  // objectId lernen wie bisher.
  if (shift.objectId && !objects.some((o) => o.id === shift.objectId)) {
    return { shift, objects };
  }
  const result = upsertObjectFromShiftAddress(objects, shift, { newId, now: todayIso() });
  return {
    shift: linkShiftToObject(shift, result.objectId),
    objects: result.objects,
  };
}

function withLearnedCatalogs(settings: Settings, shift: Shift): Settings {
  const prevCodes = settings.workCodes ?? [];
  const prevTasks = settings.customTasks ?? [];
  const learned = learnSavedValuesFromShift(prevCodes, prevTasks, shift);
  if (learned.workCodes === prevCodes && learned.customTasks === prevTasks) return settings;
  return {
    ...settings,
    ...(learned.workCodes !== prevCodes ? { workCodes: learned.workCodes } : {}),
    ...(learned.customTasks !== prevTasks ? { customTasks: learned.customTasks } : {}),
  };
}

function learnObjectsFromShifts(
  list: Shift[],
  objects: WorkObject[],
): { shifts: Shift[]; objects: WorkObject[] } {
  let objs = objects;
  const shifts = list.map((s) => {
    const learned = learnObjectsFromShift(s, objs);
    objs = learned.objects;
    return learned.shift;
  });
  return { shifts, objects: objs };
}

/* ---------- Schichten ---------- */

export function saveShift(shift: Shift) {
  const learned = learnObjectsFromShift(shift, state.objects);
  const exists = state.shifts.some((s) => s.id === learned.shift.id);
  const shifts = exists
    ? state.shifts.map((s) => (s.id === learned.shift.id ? learned.shift : s))
    : [...state.shifts, learned.shift];
  shifts.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const settings = withLearnedCatalogs(state.settings, learned.shift);
  commit({ ...state, shifts, objects: learned.objects, settings });
}

export function saveShifts(list: Shift[]) {
  const learned = learnObjectsFromShifts(list, state.objects);
  const map = new Map(state.shifts.map((s) => [s.id, s]));
  for (const s of learned.shifts) map.set(s.id, s);
  const shifts = [...map.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  let settings = state.settings;
  for (const s of learned.shifts) {
    settings = withLearnedCatalogs(settings, s);
  }
  commit({ ...state, shifts, objects: learned.objects, settings });
}

export function deleteShift(id: string) {
  commit({ ...state, shifts: state.shifts.filter((s) => s.id !== id) });
}

/**
 * D3 (Owner R4): Entfernen + Anlegen in EINEM Schritt (z. B. Abwesenheits-
 * zeitraum ändern). Kein Zwischenstand, in dem O-2-Bestätigungen fälschlich
 * aufgehoben würden.
 */
export function applyShiftChanges(removeIds: readonly string[], upserts: Shift[]) {
  const remove = new Set(removeIds);
  const learned = learnObjectsFromShifts(upserts, state.objects);
  const map = new Map(state.shifts.filter((s) => !remove.has(s.id)).map((s) => [s.id, s]));
  for (const s of learned.shifts) map.set(s.id, s);
  const shifts = [...map.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  let settings = state.settings;
  for (const s of learned.shifts) settings = withLearnedCatalogs(settings, s);
  commit({ ...state, shifts, objects: learned.objects, settings });
}

/* ---------- Jobs ---------- */

export function saveJob(job: Job) {
  const exists = state.jobs.some((j) => j.id === job.id);
  const jobs = exists ? state.jobs.map((j) => (j.id === job.id ? job : j)) : [...state.jobs, job];
  const settings = state.settings.activeJobId
    ? state.settings
    : withActiveJob(state.settings, job.id);
  commit({ ...state, jobs, settings });
}

export function deleteJob(id: string) {
  commit({
    ...state,
    jobs: state.jobs.filter((j) => j.id !== id),
    shifts: state.shifts.filter((s) => s.jobId !== id),
    settings:
      state.settings.activeJobId === id
        ? withActiveJob(state.settings, state.jobs.find((j) => j.id !== id)?.id)
        : state.settings,
  });
}

function withActiveJob(settings: Settings, jobId: string | undefined): Settings {
  const next = { ...settings };
  if (jobId) next.activeJobId = jobId;
  else delete next.activeJobId;
  return next;
}

export function nextJobColor(): string {
  const used = new Set(state.jobs.map((j) => j.color));
  return JOB_COLORS.find((c) => !used.has(c)) ?? JOB_COLORS[0]!;
}

/* ---------- Kunden & Projekte ---------- */

export function saveCustomer(customer: Customer) {
  const exists = state.customers.some((c) => c.id === customer.id);
  const customers = exists
    ? state.customers.map((c) => (c.id === customer.id ? customer : c))
    : [...state.customers, customer];
  commit({ ...state, customers });
}

export function deleteCustomer(id: string) {
  commit({
    ...state,
    customers: state.customers.filter((c) => c.id !== id),
    projects: state.projects.filter((p) => p.customerId !== id),
  });
}

export function saveProject(project: Project) {
  const exists = state.projects.some((p) => p.id === project.id);
  const projects = exists
    ? state.projects.map((p) => (p.id === project.id ? project : p))
    : [...state.projects, project];
  commit({ ...state, projects });
}

export function deleteProject(id: string) {
  commit({ ...state, projects: state.projects.filter((p) => p.id !== id) });
}

/* ---------- Lohnzahlungen ---------- */

export function savePayment(payment: Payment) {
  const exists = state.payments.some((p) => p.id === payment.id);
  const payments = exists
    ? state.payments.map((p) => (p.id === payment.id ? payment : p))
    : [...state.payments, payment];
  commit({ ...state, payments });
}

export function deletePayment(id: string) {
  commit({ ...state, payments: state.payments.filter((p) => p.id !== id) });
}

/* ---------- Sparziele ---------- */

export function saveGoal(goal: Goal) {
  const exists = state.goals.some((g) => g.id === goal.id);
  const goals = exists
    ? state.goals.map((g) => (g.id === goal.id ? goal : g))
    : [...state.goals, goal];
  commit({ ...state, goals });
}

export function deleteGoal(id: string) {
  commit({ ...state, goals: state.goals.filter((g) => g.id !== id) });
}

/* ---------- Selbstständig-Aufträge ---------- */

export function saveOrder(order: Order) {
  const exists = state.orders.some((o) => o.id === order.id);
  const orders = exists
    ? state.orders.map((o) => (o.id === order.id ? order : o))
    : [...state.orders, order];
  commit({ ...state, orders });
}

export function deleteOrder(id: string) {
  commit({ ...state, orders: state.orders.filter((o) => o.id !== id) });
}

/* ---------- Einsatzobjekte ---------- */

export function saveObject(obj: WorkObject) {
  const exists = state.objects.some((o) => o.id === obj.id);
  const objects = exists
    ? state.objects.map((o) => (o.id === obj.id ? obj : o))
    : [...state.objects, obj];
  commit({ ...state, objects });
}

export function deleteObject(id: string) {
  // Objekt entfernen; Schicht-Adressfelder bleiben. objectId-Referenzen bereinigen.
  commit({
    ...state,
    objects: state.objects.filter((o) => o.id !== id),
    shifts: clearObjectIdFromShifts(state.shifts, id),
  });
}

/** Alias: neues Objekt anlegen oder aktualisieren (Brief-API). */
export function addObject(obj: WorkObject) {
  saveObject(obj);
}

export function upsertObject(obj: WorkObject) {
  saveObject(obj);
}

export function removeObject(id: string) {
  deleteObject(id);
}

/** Gespeicherte Leistungsart anlegen/umbenennen. Schichten werden nicht geändert. */
export function upsertWorkCodeDef(item: WorkCodeDef, previousCode?: string) {
  const code = normalizeWorkCode(item.code);
  const label = normalizeCatalogText(item.label);
  if (!code || !label || isBuiltinWorkCode(code)) return;
  const prev = state.settings.workCodes ?? [];
  let next = previousCode
    ? prev.filter((c) => normalizeWorkCode(c.code) !== normalizeWorkCode(previousCode))
    : [...prev];
  const idx = next.findIndex((c) => normalizeWorkCode(c.code) === code);
  if (idx >= 0) {
    next = next.map((c, i) => (i === idx ? { code, label } : c));
  } else {
    next = [...next, { code, label }];
  }
  updateSettings({ workCodes: next });
}

export function deleteWorkCodeDef(codeRaw: string) {
  const code = normalizeWorkCode(codeRaw);
  if (!code) return;
  const prev = state.settings.workCodes ?? [];
  const workCodes = prev.filter((c) => normalizeWorkCode(c.code) !== code);
  if (workCodes.length === prev.length) return;
  updateSettings({ workCodes });
}

/** Gespeicherte Tätigkeit anlegen/umbenennen. Schichten werden nicht geändert. */
export function upsertCustomTask(valueRaw: string, previous?: string) {
  const value = normalizeCatalogText(valueRaw);
  if (!value) return;
  let next = [...(state.settings.customTasks ?? [])];
  if (previous) {
    next = next.filter((item) => normalizeTaskCompare(item) !== normalizeTaskCompare(previous));
  }
  if (!next.some((item) => normalizeTaskCompare(item) === normalizeTaskCompare(value))) {
    next = [...next, value];
  }
  updateSettings({ customTasks: next });
}

export function deleteCustomTask(valueRaw: string) {
  const compare = normalizeTaskCompare(valueRaw);
  if (!compare) return;
  const prev = state.settings.customTasks ?? [];
  const customTasks = prev.filter((item) => normalizeTaskCompare(item) !== compare);
  if (customTasks.length === prev.length) return;
  updateSettings({ customTasks });
}

/* ---------- Einstellungen ---------- */

export function updateSettings(patch: Partial<Settings>) {
  const settings = withConsistentPinSettings({ ...state.settings, ...patch });
  commit({ ...state, settings });
  applyAppearance(settings);
}

/**
 * Gerätesperre (PIN/WebAuthn) in den aktiven Bestand übernehmen, OHNE Sync
 * auszulösen – nur, wenn dort noch keine gültige PIN existiert. Wird genutzt,
 * damit ein bisher PIN-geschütztes Gerät nach der Umstellung auf Konto-
 * Namensräume nicht plötzlich ungesperrt ist. Überträgt keine Nutzerdaten.
 */
export function seedDeviceLock(source: Settings): boolean {
  if (isValidPin(state.settings.pin) || !isValidPin(source.pin) || !source.pinEnabled) return false;
  let settings: Settings = { ...state.settings, pin: source.pin, pinEnabled: true };
  if (source.biometricCredentialId && !state.settings.biometricCredentialId) {
    settings = {
      ...settings,
      biometric: source.biometric,
      biometricCredentialId: source.biometricCredentialId,
    };
  }
  commit({ ...state, settings: withConsistentPinSettings(settings) }, false);
  return true;
}

/** Biometrie abschalten und Credential-Id entfernen (exactOptionalPropertyTypes-sicher). */
export function disableBiometric() {
  const { biometricCredentialId: _drop, ...rest } = state.settings;
  const settings: Settings = { ...rest, biometric: false };
  commit({ ...state, settings });
  applyAppearance(settings);
}

export function updateSupplements(patch: Partial<Settings["supplements"]>) {
  updateSettings({ supplements: { ...state.settings.supplements, ...patch } });
}

export function updateDashboard(patch: Partial<Settings["dashboard"]>) {
  updateSettings({ dashboard: { ...state.settings.dashboard, ...patch } });
}

/* ---------- Timer ---------- */

export function startTimer(jobId?: string) {
  const timer: RunningTimer = { startedAt: Date.now(), breakMinutes: 0 };
  if (jobId) timer.jobId = jobId;
  commit({ ...state, timer }, false);
}

export function updateTimerBreak(minutes: number) {
  if (!state.timer) return;
  commit({ ...state, timer: { ...state.timer, breakMinutes: minutes } }, false);
}

export function clearTimer() {
  commit({ ...state, timer: null }, false);
}

export function getTimer(): RunningTimer | null {
  return state.timer ?? null;
}

/* ---------- Import / Export ---------- */

export function replaceAll(data: Partial<AppData>) {
  let next = normalize(data);
  const objects = ensureObjectsFromShifts(next.objects, next.shifts, {
    newId,
    now: todayIso(),
  });
  if (objects !== next.objects) next = { ...next, objects };
  next = withEnsuredCatalogs(next);
  commit(next, false);
  applyAppearance(next.settings);
}

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
