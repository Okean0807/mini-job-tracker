import { Play } from "lucide-react";
import { toast } from "sonner";

import { SpriteIcon } from "@/components/minijob/SpriteIcon";
import { Button } from "@/components/ui/button";
import { useTimerNow } from "@/hooks/use-timer-now";
import { useT } from "@/lib/i18n";
import { startTimer, updateTimerBreak } from "@/lib/minijob/store";
import type { Job, RunningTimer, Settings } from "@/lib/minijob/types";
import { timerBreakMinutes, timerJob } from "@/lib/minijob/work-timer";

interface WorkTimerProps {
  timer: RunningTimer | null | undefined;
  jobs: Job[];
  settings: Settings;
}

/** Start der Stempeluhr. Läuft sie, zeigt die obere Kapsel Zeit und Steuerung; hier bleibt die Pause. */
export function WorkTimer({ timer, jobs, settings }: WorkTimerProps) {
  const { t } = useT();
  const now = useTimerNow(timer);
  const activeJob = timerJob(timer, { jobs, settings });
  const breakMinutes = timer ? Math.round(timerBreakMinutes(timer, now)) : 0;

  const tile =
    "flex h-full w-full min-w-0 flex-col rounded-2xl border bg-card p-3.5 text-left shadow-card only:col-span-full";
  const job = (
    <span className="mt-1.5 block w-full truncate text-xs text-muted-foreground">
      {activeJob ? activeJob.name : t("timer.noJob")}
      {breakMinutes ? ` ${t("timer.breakMinutes", { minutes: breakMinutes })}` : ""}
    </span>
  );

  if (timer) {
    return (
      <div className={tile} data-testid="timer-tile">
        <p className="text-sm font-semibold">
          {t(timer.pausedAt == null ? "timer.runningAbove" : "timer.pausedAbove")}
        </p>
        {job}
        <Button
          variant="outline"
          size="sm"
          className="mt-2 w-full"
          onClick={() => updateTimerBreak(timer.breakMinutes + 15)}
        >
          <SpriteIcon name="status-break" className="size-4" /> {t("timer.addBreak")}
        </Button>
      </div>
    );
  }
  return (
    <button
      type="button"
      className={tile}
      data-testid="timer-tile"
      onClick={() => {
        startTimer(activeJob?.id);
        toast.success(t("timer.startedToast"));
      }}
    >
      <span className="flex w-full items-center justify-between gap-2 text-sm font-semibold">
        {t("timer.tile")}
        <Play className="size-4 shrink-0 text-primary" aria-hidden />
      </span>
      {job}
      <span className="mt-auto pt-1 text-xs font-semibold">{t("timer.start")}</span>
    </button>
  );
}
