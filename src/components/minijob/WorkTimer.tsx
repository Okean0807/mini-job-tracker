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

  return (
    <div className="rounded-2xl border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("timer.tracking")}
          </p>
          {timer ? (
            <p className="mt-1 text-sm font-semibold">
              {t(timer.pausedAt == null ? "timer.runningAbove" : "timer.pausedAbove")}
            </p>
          ) : (
            <p className="mt-1 text-3xl font-bold tabular-nums">00:00:00</p>
          )}
          <p className="text-xs text-muted-foreground">
            {activeJob ? activeJob.name : t("timer.noJob")}
            {breakMinutes ? ` ${t("timer.breakMinutes", { minutes: breakMinutes })}` : ""}
          </p>
        </div>
        {timer ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => updateTimerBreak(timer.breakMinutes + 15)}
          >
            <SpriteIcon name="status-break" className="size-4" /> {t("timer.addBreak")}
          </Button>
        ) : (
          <Button
            size="lg"
            onClick={() => {
              startTimer(activeJob?.id);
              toast.success(t("timer.startedToast"));
            }}
          >
            <Play className="size-4" /> {t("timer.start")}
          </Button>
        )}
      </div>
    </div>
  );
}
