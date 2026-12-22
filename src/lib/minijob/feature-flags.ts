/**
 * v1.0 Release-Schalter (Entscheidungen D-29, D-30, D-31, Teamlead, 10.12.2026).
 *
 * Feste Konstanten, keine Umgebungsvariablen: der Stand von v1.0 ist im Code
 * nachvollziehbar. Der Code der abgeschalteten Funktionen bleibt erhalten
 * (v1.1); Tests schalten einzelne Flags über {@link setFeatureOverridesForTest}.
 */

/** v1.1 (T-46a): Cloud (Konto, Google-Anmeldung, E2E-Synchronisierung mit Art. 9 DSGVO, Dateiablage) aktiviert. */
export const CLOUD_FEATURES_ENABLED = true;
/** D-30: Betrag der Entgeltfortzahlung im Krankheitsfall (€). Krankheitstage selbst bleiben. */
export const SICK_PAY_ESTIMATE_ENABLED = false;
/** D-31: Spracheingabe (Web Speech API). */
export const VOICE_INPUT_ENABLED = false;

export interface FeatureOverrides {
  cloud?: boolean;
  sickPay?: boolean;
  voice?: boolean;
}

/**
 * Die Überschreibungen liegen auf `globalThis`, damit sie ein `vi.resetModules()`
 * in Tests überstehen (frische Modulinstanz sieht dieselben Overrides).
 */
const OVERRIDES_KEY = "__mjFeatureOverridesForTest";
type OverrideHost = { [OVERRIDES_KEY]?: FeatureOverrides };

function currentOverrides(): FeatureOverrides {
  return (globalThis as OverrideHost)[OVERRIDES_KEY] ?? {};
}

/** Nur für Tests: überschreibt Flags; `setFeatureOverridesForTest({})` stellt den Release-Stand wieder her. */
export function setFeatureOverridesForTest(next: FeatureOverrides): void {
  (globalThis as OverrideHost)[OVERRIDES_KEY] = { ...next };
}

export function isCloudEnabled(): boolean {
  return currentOverrides().cloud ?? CLOUD_FEATURES_ENABLED;
}

export function isSickPayEstimateEnabled(): boolean {
  return currentOverrides().sickPay ?? SICK_PAY_ESTIMATE_ENABLED;
}

export function isVoiceInputEnabled(): boolean {
  return currentOverrides().voice ?? VOICE_INPUT_ENABLED;
}
