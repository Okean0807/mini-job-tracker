import type { Shift } from "@/lib/minijob/types";

/** YYYY-MM-DD in local time (no timezone conversion). */
export function localIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * D2 (UI only): true when the list contains entries dated after today.
 * The "Verdienst" tile sums all entries of the month (incl. planned ones),
 * while the Minijob limit counts only entries up to today. This flag drives
 * the explanatory label; it does not influence any calculation.
 */
export function hasPlannedEntries(
  shifts: readonly Pick<Shift, "date">[],
  referenceDate: string = localIsoDate(),
): boolean {
  return shifts.some((shift) => shift.date > referenceDate);
}
