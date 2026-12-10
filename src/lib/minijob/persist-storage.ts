/**
 * D-31 / Schutz vor Datenverlust: Da v1.0 alle Daten nur auf dem Gerät hält, wird der
 * Browser einmal beim Start gebeten, den Speicher als dauerhaft zu markieren
 * (`navigator.storage.persist()`). Stille Funktion: kein Dialog, Fehler werden verschluckt.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = typeof navigator === "undefined" ? undefined : navigator.storage;
    if (!storage || typeof storage.persist !== "function") return false;
    return Boolean(await storage.persist());
  } catch {
    return false;
  }
}
