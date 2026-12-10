import { getData, updateSettings } from "./store";
import type { Settings } from "./types";

/**
 * D-31: Standortabfrage nur nach eigener Einwilligung. Ohne `geoConsent.granted`
 * (Altbestand, Backup ohne Feld, Ablehnung, Widerruf) wird `navigator.geolocation`
 * nie aufgerufen. Gespeicherte Koordinaten in Einträgen bleiben beim Widerruf erhalten.
 */
export class GeoConsentRequiredError extends Error {
  constructor() {
    super("geo-consent-required");
    this.name = "GeoConsentRequiredError";
  }
}

export function hasGeoConsent(
  settings: Pick<Settings, "geoConsent"> = getData().settings,
): boolean {
  return settings.geoConsent?.granted === true;
}

export function setGeoConsent(granted: boolean): void {
  updateSettings({ geoConsent: { granted, at: new Date().toISOString() } });
}
