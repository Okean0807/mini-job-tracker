/**
 * Schutz vor Datenverlust: Da v1.0 alle Daten nur auf dem Gerät hält, wird der
 * Browser einmal beim Start gebeten, den Speicher als dauerhaft zu markieren
 * (`StorageManager.persist()`, D-31). Stille Funktion: kein Dialog, Fehler werden verschluckt.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined") return false;
    if (typeof navigator.storage?.persist !== "function") return false;
    return Boolean(await navigator.storage.persist());
  } catch {
    return false;
  }
}
