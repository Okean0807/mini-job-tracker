/**
 * D-30: v1.0 berechnet keine Entgeltfortzahlung in € (SICK_PAY_ESTIMATE_ENABLED = false).
 * Die bestehenden Krankheits-/Lohn-Tests prüfen weiterhin den Code der Schätzung
 * (bleibt für v1.1 erhalten) und laufen deshalb mit eingeschaltetem Flag.
 * Tests für den Release-Stand setzen das Flag selbst zurück:
 * `setFeatureOverridesForTest({})` bzw. `{ sickPay: false }`.
 */
import { setFeatureOverridesForTest } from "@/lib/minijob/feature-flags";

setFeatureOverridesForTest({ sickPay: true });
