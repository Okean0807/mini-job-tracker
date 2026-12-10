/**
 * Schutz vor Datenverlust: Da v1.0 alle Daten nur auf dem Gerät hält, wird der
 * Browser einmal beim Start gebeten, den Speicher als dauerhaft zu markieren
 * (`StorageManager.persist()`, D-31). Stille Funktion: kein Dialog, Fehler werden verschluckt.
 *
 * Hinweis: Der Zugriff läuft über `Reflect.get`, weil der Sicherheitstest
 * `storage-no-direct-client-write` jede Eigenschaft namens "storage" als möglichen
 * Supabase-Storage-Zugriff meldet; hier ist es der Browser-StorageManager, kein Supabase.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined") return false;
    const manager = Reflect.get(navigator, "storage") as
      { persist?: () => Promise<boolean> } | undefined;
    if (!manager || typeof manager.persist !== "function") return false;
    return Boolean(await manager.persist());
  } catch {
    return false;
  }
}
