import { isoDate, timeFromDate } from "./calc";
import { suggestedRate } from "./rate";
import { addShift, context, payrollOf } from "./service";
import { clearTimer, getData } from "./store";
import type { AppData, Job, RunningTimer, Shift } from "./types";

/** Einzige Stelle für Zeit, Pause, Verdienst und Speichern der laufenden Stempeluhr. */

type TimerData = Pick<AppData, "jobs" | "settings">;

export function timerJob(
  timer: RunningTimer | null | undefined,
  { jobs, settings }: TimerData,
): Job | undefined {
  return jobs.find((j) => j.id === (timer?.jobId ?? settings.activeJobId)) ?? jobs[0];
}

/** Pause in Minuten (nicht gerundet) einschließlich der gerade laufenden. */
export function timerBreakMinutes(timer: RunningTimer, now: number): number {
  const open = timer.pausedAt == null ? 0 : Math.max(0, now - timer.pausedAt) / 60_000;
  return timer.breakMinutes + open;
}

/** Arbeitszeit in Sekunden ohne Pausen; steht während einer Pause still. */
export function timerWorkedSeconds(timer: RunningTimer, now: number): number {
  const gross = (now - timer.startedAt) / 1000;
  return Math.max(0, Math.round(gross - timerBreakMinutes(timer, now) * 60));
}

function timerShift(timer: RunningTimer, now: number, data: TimerData): Omit<Shift, "id"> {
  const startedAt = new Date(timer.startedAt);
  return {
    kind: "arbeit",
    date: isoDate(startedAt),
    start: timeFromDate(startedAt),
    end: timeFromDate(new Date(now)),
    breakMinutes: Math.round(timerBreakMinutes(timer, now)),
    rate: suggestedRate({ jobId: timerJob(timer, data)?.id }, data),
    ...(timer.jobId ? { jobId: timer.jobId } : {}),
  };
}

/** Verdienst des Eintrags, den „Stopp“ jetzt speichern würde (inkl. Zuschläge, minutengenau). */
export function timerEarnings(timer: RunningTimer, now: number, data: AppData): number {
  const shift = timerShift(timer, now, data);
  // Gleiche Start- und Endminute gilt in der Nachtberechnung als 24 Stunden.
  if (shift.start === shift.end) return 0;
  return payrollOf({ ...shift, id: "timer" }, context(data)).earnings;
}

/** Stempeluhr beenden und als Arbeitseintrag speichern. */
export function finishTimer(now = Date.now()): void {
  const data = getData();
  if (!data.timer) return;
  addShift(timerShift(data.timer, now, data));
  clearTimer();
}
