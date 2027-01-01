import { isoDate } from "./calc";
import { context } from "./service";
import { monthUsage } from "./limits";
import { activityOptions, limitReliabilityFlags, statusUnreliable } from "./multi-minijob";
import type { AppData, Shift } from "./types";

export interface EntryLimitWarning {
  /** Verdienst des Monats mit diesem Eintrag (inkl. geplanter Einträge). */
  total: number;
  limit: number;
}

/**
 * Liegt der Monat des Eintrags MIT ihm über der Monatsgrenze? Reine Vorschau mit derselben
 * Rechnung wie die Grenzkarte. Krankheitstage (D-30) und Einträge ohne Betrag lösen nichts aus,
 * ebenso Monate, deren Status nicht belastbar ist (O4).
 */
export function entryLimitWarning(entry: Shift, data: AppData): EntryLimitWarning | null {
  if (entry.kind === "krank") return null;
  const [year, month] = entry.date.split("-").map(Number);
  if (!year || !month) return null;
  const others = data.shifts.filter((s) => s.id !== entry.id);
  const shifts = [...others, entry];
  const { resolve } = context(data);
  const monthEnd = isoDate(new Date(year, month, 0));
  const total = (list: Shift[]) =>
    monthUsage(list, resolve, data.settings, year, month - 1, monthEnd);
  const after = total(shifts);
  const limit = after.earningsLimit;
  if (!(limit > 0) || after.earnings <= limit + 0.005) return null;
  if (after.earnings <= total(others).earnings + 0.005) return null;
  const flags = limitReliabilityFlags(
    data.jobs,
    shifts,
    year,
    month - 1,
    activityOptions(data.settings),
  );
  if (statusUnreliable(flags).month) return null;
  return { total: after.earnings, limit };
}
