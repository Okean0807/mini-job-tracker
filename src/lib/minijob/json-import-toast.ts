import { toast } from "sonner";

import type { TFunction } from "@/lib/i18n";

import { restoreLocalBackupFile } from "./local-backup-restore";

/** JSON-Sicherung einlesen und das Ergebnis melden (Lokale Sicherung + Lokale Daten). */
export async function importJsonBackupWithToast(file: Blob, t: TFunction): Promise<void> {
  // Datei wird async gelesen: nur in den Namensraum schreiben, der beim Start aktiv war.
  const result = await restoreLocalBackupFile(file);
  if (result === "stale") return;
  if (result === "invalid") toast.error(t("set.localBackup.invalid"));
  else if (result === "read-error") toast.error(t("error.fileRead"));
  else toast.success(t("set.localBackup.restored"));
}
