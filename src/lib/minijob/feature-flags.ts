/**
 * v1.0 Release-Schalter (Entscheidungen D-29, D-30, D-31, Teamlead, 10.12.2026).
 *
 * Feste Konstanten, keine Umgebungsvariablen: der Stand von v1.0 ist im Code
 * nachvollziehbar. Der Code der abgeschalteten Funktionen bleibt erhalten
 * (v1.1); Tests schalten einzelne Flags über {@link setFeatureOverridesForTest}.
 */

/** D-29: Cloud (Konto, Google-Anmeldung, Synchronisierung, Dateiablage). v1.0 = nur auf dem Gerät. */
export const CLOUD_FEATURES_ENABLED = false;
/** D-30: Betrag der Entgeltfortzahlung im Krankheitsfall (€). Krankheitstage selbst bleiben. */
export const SICK_PAY_ESTIMATE_ENABLED = false;
/** D-31: Spracheingabe (Web Speech API). */
export const VOICE_INPUT_ENABLED = false;

export interface FeatureOverrides {
  cloud?: boolean;
  sickPay?: boolean;
  voice?: boolean;
}

let overrides: FeatureOverrides = {};

/** Nur für Tests: überschreibt Flags; `setFeatureOverridesForTest({})` stellt den Release-Stand wieder her. */
export function setFeatureOverridesForTest(next: FeatureOverrides): void {
  overrides = { ...next };
}

export function isCloudEnabled(): boolean {
  return overrides.cloud ?? CLOUD_FEATURES_ENABLED;
}

export function isSickPayEstimateEnabled(): boolean {
  return overrides.sickPay ?? SICK_PAY_ESTIMATE_ENABLED;
}

export function isVoiceInputEnabled(): boolean {
  return overrides.voice ?? VOICE_INPUT_ENABLED;
}
