import type { AppData, Settings } from "./types";

/**
 * Bis v2.0.2 gab es eine App-Sperre (PIN, WebAuthn). Alte Datenstände, Backups und
 * Cloud-Kopien enthalten diese Felder noch: Sie werden gelesen, aber nie wieder übernommen
 * oder hochgeladen.
 */
export function withoutDeviceAuth(settings: Settings): Settings {
  const { pin: _pin, biometricCredentialId: _cred, ...rest } = settings;
  return { ...rest, pinEnabled: false, biometric: false };
}

/** Deep-clone app data for cloud upload with device-local auth removed. */
export function stripDeviceAuthForCloud(data: AppData): AppData {
  const clone = JSON.parse(JSON.stringify({ ...data, timer: null })) as AppData;
  clone.settings = withoutDeviceAuth(clone.settings);
  return clone;
}
