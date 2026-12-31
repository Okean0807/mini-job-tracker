import { isMinijobEmployment } from "./legal/employment";
import { limitLevel, type LimitLevel } from "./limit-alert";
import type { LimitUsage } from "./limits";
import { suggestedRate } from "./rate";
import type { AppData, Job } from "./types";

/** „Was wäre wenn?“: reine Vorschau auf die Monatsgrenze, liest und schreibt keinen Speicher. */

export const WHAT_IF_HOURS = [2, 4, 6] as const;

export interface WhatIfBasis {
  job: Job;
  rate: number;
}

/** Aktiver Minijob, sonst der erste offene: nur Minijob-Stunden zählen zur Grenze. */
export function whatIfBasis({
  jobs,
  settings,
}: Pick<AppData, "jobs" | "settings">): WhatIfBasis | null {
  const open = jobs.filter((job) => !job.archived && isMinijobEmployment(job));
  const job = open.find((j) => j.id === settings.activeJobId) ?? open[0];
  if (!job) return null;
  const rate = suggestedRate({ jobId: job.id }, { jobs, settings });
  return rate > 0 ? { job, rate } : null;
}

export interface WhatIfResult {
  extra: number;
  projected: number;
  /** Anteil an der Monatsgrenze in Prozent. */
  share: number;
  level: LimitLevel;
  /** Genau auf der Grenze ist noch keine Überschreitung. */
  exceeded: boolean;
  overBy: number;
  left: number;
  includesPlanned: boolean;
}

const cents = (value: number) => Math.round(value * 100) / 100;

export function whatIf(
  usage: Pick<LimitUsage, "earnings" | "earningsLimit" | "expectedAdditional">,
  rate: number,
  hours: number,
): WhatIfResult {
  const extra = cents(rate * hours);
  const projected = cents(usage.earnings + usage.expectedAdditional + extra);
  const limit = usage.earningsLimit;
  const share = limit > 0 ? (projected / limit) * 100 : 0;
  const difference = cents(limit - projected);
  return {
    extra,
    projected,
    share,
    level: limitLevel(share),
    exceeded: limit > 0 && difference < 0,
    overBy: Math.max(0, -difference),
    left: Math.max(0, difference),
    includesPlanned: usage.expectedAdditional > 0.005,
  };
}
