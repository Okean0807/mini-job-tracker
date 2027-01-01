import { Link } from "@tanstack/react-router";
import { Pause, Play, Square } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { toast } from "sonner";

import { useTimerNow } from "@/hooks/use-timer-now";
import { useT } from "@/lib/i18n";
import { formatClock, formatEuro } from "@/lib/minijob/calc";
import { useSyncState } from "@/lib/minijob/cloud";
import { isCloudEnabled } from "@/lib/minijob/feature-flags";
import { islandStatus, type IslandStatus } from "@/lib/minijob/island-status";
import { requestSettingsTab } from "@/lib/minijob/settings-tab";
import { pauseTimer, resumeTimer, useAppData } from "@/lib/minijob/store";
import type { RunningTimer } from "@/lib/minijob/types";
import { finishTimer, timerEarnings, timerWorkedSeconds } from "@/lib/minijob/work-timer";

import type { VaultDialogMode } from "./VaultUnlockHost";

const VaultUnlockHost = lazy(() => import("@/components/minijob/VaultUnlockHost"));

const DOT: Record<IslandStatus, string> = {
  local: "bg-muted-foreground",
  active: "bg-[var(--limit-ok)]",
  syncing: "bg-[var(--limit-ok)] animate-pulse",
  locked: "bg-[var(--limit-near)]",
  setup: "bg-[var(--limit-near)]",
  offline: "bg-[var(--limit-near)]",
  problem: "bg-destructive",
};

/** Obere Kapsel: ruhend Sicherungsstatus, bei laufender Stempeluhr Zeit, Verdienst und Steuerung. */
export function DynamicIslandBar() {
  const { timer } = useAppData();
  return (
    <div className="island-wrap" data-testid="dynamic-island">
      {timer ? <TimerIsland timer={timer} /> : <StatusIsland />}
    </div>
  );
}

function StatusIsland() {
  const { t } = useT();
  const status = islandStatus(useSyncState(), isCloudEnabled());
  const [dialog, setDialog] = useState<VaultDialogMode | null>(null);
  const [unlockUsed, setUnlockUsed] = useState(false);
  const label = t(`island.${status}`);
  const content = (
    <>
      <span className={`size-2 shrink-0 rounded-full ${DOT[status]}`} aria-hidden />
      <span>{label}</span>
    </>
  );
  return (
    <>
      {status === "locked" || status === "setup" ? (
        <button
          type="button"
          className="island glass"
          data-status={status}
          aria-label={`${label} – ${t(status === "setup" ? "island.setupHint" : "island.unlockHint")}`}
          onClick={() => {
            setUnlockUsed(true);
            setDialog(status === "setup" ? "setup" : "unlock");
          }}
        >
          {content}
        </button>
      ) : (
        <Link
          to="/einstellungen"
          className="island glass"
          data-status={status}
          aria-label={`${label} – ${t("island.settingsHint")}`}
          onClick={() => requestSettingsTab(isCloudEnabled() ? "konto" : "allgemein")}
        >
          {content}
        </Link>
      )}
      {unlockUsed ? (
        <Suspense fallback={null}>
          <VaultUnlockHost mode={dialog} onModeChange={setDialog} />
        </Suspense>
      ) : null}
    </>
  );
}

function TimerIsland({ timer }: { timer: RunningTimer }) {
  const { t } = useT();
  const data = useAppData();
  const now = useTimerNow(timer);
  const paused = timer.pausedAt != null;
  const minute = Math.floor(now / 60_000);
  const earnings = useMemo(
    () => timerEarnings(timer, Math.max(timer.startedAt, minute * 60_000), data),
    [timer, minute, data],
  );

  return (
    <section
      className="island island-live"
      data-status={paused ? "paused" : "running"}
      aria-label={t("island.timerLabel")}
    >
      <span
        className={`size-2.5 shrink-0 rounded-full ${paused ? "bg-amber-400" : "animate-pulse bg-green-400"}`}
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5 tabular-nums">
        <span role="timer" className="text-lg font-bold leading-tight">
          {formatClock(timerWorkedSeconds(timer, now))}
        </span>
        <span className="text-sm leading-tight text-[#c3cad9]" data-testid="island-earnings">
          {formatEuro(earnings)}
        </span>
        {paused ? <span className="sr-only">{t("island.paused")}</span> : null}
      </div>
      <button
        type="button"
        className="island-action bg-white/15"
        aria-label={t(paused ? "island.resume" : "island.pause")}
        onClick={() => (paused ? resumeTimer() : pauseTimer())}
      >
        {paused ? (
          <Play className="size-5" aria-hidden />
        ) : (
          <Pause className="size-5" aria-hidden />
        )}
      </button>
      <button
        type="button"
        className="island-action bg-[#ff9d9d] text-[#2a0508]"
        aria-label={t("island.stop")}
        onClick={() => {
          finishTimer();
          toast.success(t("timer.savedToast"));
        }}
      >
        <Square className="size-4 fill-current" aria-hidden />
      </button>
    </section>
  );
}
