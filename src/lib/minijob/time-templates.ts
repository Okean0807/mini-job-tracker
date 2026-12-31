import { absoluteRange, isTimeValue } from "./entry-suggest";
import type { Shift } from "./types";

export interface TimeTemplate {
  start: string;
  end: string;
  breakMinutes: number;
}

/** Die zuletzt verwendeten, verschiedenen Arbeitszeiten eines Jobs (neueste zuerst). */
export function timeTemplates(
  shifts: readonly Shift[],
  jobId: string | undefined,
  max = 3,
): TimeTemplate[] {
  const seen = new Map<string, TimeTemplate>();
  const usable = shifts
    .filter((s) => s.kind === "arbeit" && (s.jobId ?? "") === (jobId ?? ""))
    .filter((s) => isTimeValue(s.start) && isTimeValue(s.end) && s.start !== s.end)
    .sort((a, b) => absoluteRange(b).to - absoluteRange(a).to);
  for (const { start, end, breakMinutes } of usable) {
    const key = `${start}|${end}|${breakMinutes || 0}`;
    if (!seen.has(key)) seen.set(key, { start, end, breakMinutes: breakMinutes || 0 });
    if (seen.size === max) break;
  }
  return [...seen.values()];
}
