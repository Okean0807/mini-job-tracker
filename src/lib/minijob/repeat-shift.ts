import { shiftHours } from "./calc";
import { absoluteRange, repeatPayload } from "./entry-suggest";
import { validateEntry } from "./entry-validate";
import { suggestedRate } from "./rate";
import { needsRetroConfirmation, retroImpact, type RetroImpact } from "./retro-impact";
import { context, payrollOf } from "./service";
import type { AppData, Job, Shift } from "./types";

export interface RepeatPlan {
  shift: Omit<Shift, "id">;
  job: Job | undefined;
  hours: number;
  earnings: number;
  /** Heute gibt es schon einen Eintrag in dieser Zeit: ein Tipp würde doppelt erfassen. */
  blocked: boolean;
}

const PENDING_ID = "__repeat__";

/**
 * Letzte Arbeitsschicht (nie eine geplante) als neuer Eintrag für heute. Zeiten und Pause bleiben,
 * Einsatzort und Leistungsart wie bei „Letzten Eintrag übernehmen“, der Lohn gilt zum heutigen Tag.
 */
export function repeatPlan(data: AppData, today: string): RepeatPlan | null {
  const candidates = data.shifts
    .filter((s) => s.kind === "arbeit" && s.date <= today)
    .filter((s) => !s.jobId || data.jobs.some((j) => j.id === s.jobId && !j.archived))
    .sort((a, b) => absoluteRange(b).to - absoluteRange(a).to);
  for (const source of candidates) {
    const payload = repeatPayload({
      shifts: [source],
      objects: data.objects,
      ...(source.jobId ? { jobId: source.jobId } : {}),
    });
    if (!payload || shiftHours(source) <= 0) continue;
    const { sourceId: _id, sourceDate: _date, tasks, ...values } = payload;
    const job = data.jobs.find((j) => j.id === source.jobId);
    const shift: Omit<Shift, "id"> = {
      ...values,
      kind: "arbeit",
      date: today,
      start: source.start,
      end: source.end,
      rate: job ? suggestedRate({ jobId: job.id }, data) : data.settings.defaultRate,
      ...(tasks.length ? { tasks } : {}),
      ...(source.jobId ? { jobId: source.jobId } : {}),
      createdAt: today,
    };
    const { errors, warnings } = validateEntry(
      {
        kind: "arbeit",
        date: today,
        start: source.start,
        end: source.end,
        breakMinutes: payload.breakMinutes,
        ...(source.jobId ? { jobId: source.jobId } : {}),
      },
      { shifts: data.shifts },
    );
    return {
      shift,
      job,
      hours: shiftHours({ ...shift, id: PENDING_ID }),
      earnings: payrollOf({ ...shift, id: PENDING_ID }, context(data)).earnings,
      blocked:
        errors.length > 0 || warnings.some((w) => w.code === "overlap" || w.code === "duplicate"),
    };
  }
  return null;
}

/** Auswirkung auf andere Einträge (D3) – gleiche Prüfung wie im Eintrags-Dialog. */
export function repeatRetroImpact(plan: RepeatPlan, data: AppData): RetroImpact | null {
  const after = [...data.shifts, { ...plan.shift, id: PENDING_ID }];
  const impact = retroImpact(data.shifts, after, data.jobs, data.settings, [PENDING_ID]);
  return needsRetroConfirmation(impact) ? impact : null;
}
