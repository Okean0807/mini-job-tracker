import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/minijob/ConfirmDialog";
import { useT } from "@/lib/i18n";
import { importJsonBackupWithToast } from "@/lib/minijob/json-import-toast";
import { readLocalBackupFile } from "@/lib/minijob/local-backup-restore";
import { SHARE_MAX_BYTES, SHARE_PARAM, takeSharedBackup } from "@/lib/minijob/share-target";

type Shared = { file: Blob; jobs: number; entries: number };

/**
 * Per Android-Teilen empfangenes JSON-Backup (`/einstellungen?shared-backup=1`) prüfen und nach
 * Rückfrage importieren. Liegt im Root, damit nichts hinter PIN-Sperre oder Assistent aufgeht.
 */
export function SharedBackupImport() {
  const { t } = useT();
  const navigate = useNavigate();
  const status = useRouterState({
    select: ({ location }) =>
      location.pathname.replace(/\/$/, "") === "/einstellungen"
        ? new URLSearchParams(location.searchStr).get(SHARE_PARAM)
        : null,
  });
  const [shared, setShared] = useState<Shared | null>(null);

  useEffect(() => {
    if (status === null) return;
    void navigate({ to: "/einstellungen", search: {}, replace: true });
    void receive();

    async function receive() {
      const file = await takeSharedBackup().catch(() => null);
      if (status === "too-large" || (file && file.size > SHARE_MAX_BYTES)) {
        toast.error(t("share.tooLarge", { mb: SHARE_MAX_BYTES / 1024 / 1024 }));
        return;
      }
      if (!file) {
        toast.error(t("share.missing"));
        return;
      }
      const data = await readLocalBackupFile(file);
      if (typeof data === "string") {
        toast.error(t("set.localBackup.invalid"));
        return;
      }
      setShared({ file, jobs: data.jobs.length, entries: data.shifts.length });
    }
    // Nur der URL-Parameter löst den Empfang aus; er wird sofort entfernt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  return (
    <ConfirmDialog
      open={shared !== null}
      title={t("share.title")}
      confirmLabel={t("share.import")}
      testId="shared-backup-dialog"
      onClose={() => setShared(null)}
      onConfirm={() => {
        if (shared) void importJsonBackupWithToast(shared.file, t);
      }}
    >
      {shared ? (
        <p className="font-medium text-foreground">
          {t("cloud.history.summary", { jobs: shared.jobs, entries: shared.entries })}
        </p>
      ) : null}
      <p>{t("share.body")}</p>
    </ConfirmDialog>
  );
}
