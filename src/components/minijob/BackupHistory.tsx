import { ChevronDown, History } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SpriteIcon } from "@/components/minijob/SpriteIcon";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useT } from "@/lib/i18n";
import { formatDate } from "@/lib/minijob/calc";
import {
  listBackupSnapshots,
  previewBackupSnapshot,
  restoreBackupSnapshot,
  useSyncState,
} from "@/lib/minijob/cloud";
import {
  useSnapshotListState,
  type BackupSnapshotMeta,
  type SnapshotSummary,
} from "@/lib/minijob/cloud-snapshots";
import { syncActionErrorMessage } from "@/lib/minijob/sync-action-error";

type Pending = { snapshot: BackupSnapshotMeta; summary: SnapshotSummary };

export function BackupHistory({
  busy,
  setBusy,
}: {
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const { t, locale } = useT();
  const sync = useSyncState();
  const list = useSnapshotListState();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);

  const granted = sync.consentStatus === "granted";
  const { vaultUnlocked } = sync;

  // "idle" = noch nie geladen oder Cache geleert (neue Version, Kontowechsel, Widerruf).
  useEffect(() => {
    if (open && granted && list.status === "idle")
      void listBackupSnapshots().catch(() => undefined);
  }, [open, granted, list.status]);

  useEffect(() => {
    if (!granted || !vaultUnlocked) setPending(null);
  }, [granted, vaultUnlocked]);

  if (!granted) return null;

  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

  async function guarded(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      const message = syncActionErrorMessage(error, t("error.sync"));
      if (message) toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const preview = (snapshot: BackupSnapshotMeta) =>
    guarded(async () => {
      const { jobsCount, entriesCount, dateRange } = await previewBackupSnapshot(snapshot.id);
      setPending({ snapshot, summary: { jobsCount, entriesCount, dateRange } });
    });

  const restore = (snapshot: BackupSnapshotMeta) =>
    guarded(async () => {
      try {
        await restoreBackupSnapshot(snapshot.id);
        toast.success(t("cloud.history.restored"));
      } finally {
        setPending(null);
      }
    });

  const summary = pending?.summary;

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-xl border border-border/60 bg-muted/20"
      data-testid="backup-history"
    >
      <CollapsibleTrigger
        className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-xs font-medium"
        data-testid="backup-history-toggle"
      >
        <History className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">{t("cloud.history.title")}</span>
        <ChevronDown
          className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 px-3 pb-3">
        <p className="text-[11px] text-muted-foreground">{t("cloud.history.hint")}</p>
        {!vaultUnlocked ? (
          <p className="text-xs text-muted-foreground" data-testid="backup-history-locked">
            {t("cloud.history.locked")}
          </p>
        ) : null}
        {list.status === "error" ? (
          <div className="space-y-2" role="alert">
            <p className="text-xs text-destructive">{t("cloud.history.loadError")}</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void listBackupSnapshots().catch(() => undefined)}
            >
              {t("cloud.history.retry")}
            </Button>
          </div>
        ) : list.items.length > 0 ? (
          <ul className="divide-y divide-border/60">
            {list.items.map((snapshot) => (
              <li
                key={snapshot.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
                data-testid="backup-history-item"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium">{when(snapshot.created_at)}</p>
                  <span className="inline-block rounded-full border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">
                    {t(`cloud.history.reason.${snapshot.reason}`)}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || !vaultUnlocked}
                  aria-label={`${t("cloud.history.restore")}: ${when(snapshot.created_at)}`}
                  onClick={() => void preview(snapshot)}
                >
                  {t("cloud.history.restore")}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-center">
            {list.status === "ready" ? (
              <SpriteIcon
                name="empty-cloud"
                className="mx-auto mb-1 h-16 w-24 text-muted-foreground"
              />
            ) : null}
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {t(list.status === "ready" ? "cloud.history.empty" : "cloud.history.loading")}
            </p>
          </div>
        )}
      </CollapsibleContent>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(next) => {
          if (!next && !busy) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("cloud.history.dialogTitle")}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                {pending && summary ? (
                  <>
                    <p>{t("cloud.history.version", { date: when(pending.snapshot.created_at) })}</p>
                    <p className="font-medium text-foreground" data-testid="backup-history-summary">
                      {t("cloud.history.summary", {
                        jobs: summary.jobsCount,
                        entries: summary.entriesCount,
                      })}
                    </p>
                    {summary.dateRange ? (
                      <p>
                        {t("cloud.history.range", {
                          from: formatDate(summary.dateRange.from, locale),
                          to: formatDate(summary.dateRange.to, locale),
                        })}
                      </p>
                    ) : null}
                  </>
                ) : null}
                <p>{t("cloud.history.warning")}</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("action.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              data-testid="backup-history-confirm"
              onClick={(e) => {
                e.preventDefault();
                if (pending) void restore(pending.snapshot);
              }}
            >
              {t("cloud.history.restore")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Collapsible>
  );
}
