import { isValidPayload } from "./payload";
import { getScopeGeneration, isScopeCurrent, replaceAll } from "./store";
import type { AppData } from "./types";

export type LocalBackupRestoreResult = "restored" | "invalid" | "read-error" | "stale";

/** JSON-Sicherung lesen und prüfen, ohne etwas zu übernehmen. */
export function readLocalBackupFile(file: Blob): Promise<AppData | "invalid" | "read-error"> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve("read-error");
    reader.onload = () => {
      try {
        const data: unknown = JSON.parse(String(reader.result));
        resolve(isValidPayload(data) ? data : "invalid");
      } catch {
        resolve("read-error");
      }
    };
    reader.readAsText(file);
  });
}

/**
 * Lokale JSON-Sicherung (Einstellungen → Lokale Sicherung) einlesen und
 * übernehmen. Die Datei wird async gelesen: wechselt währenddessen Konto oder
 * Namensraum, wird nichts geschrieben ("stale").
 */
export async function restoreLocalBackupFile(file: Blob): Promise<LocalBackupRestoreResult> {
  const generation = getScopeGeneration();
  const data = await readLocalBackupFile(file);
  if (!isScopeCurrent(generation)) return "stale";
  if (typeof data === "string") return data;
  try {
    replaceAll(data);
    return "restored";
  } catch {
    return "read-error";
  }
}
