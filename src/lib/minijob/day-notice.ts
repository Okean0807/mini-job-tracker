import { shiftPayroll, type SickCaseNotice } from "./payroll";
import type { ResolveOptions } from "./resolve";
import type { Shift } from "./types";

/** Erster Krankheitsfall-Hinweis des Tages (wie in ShiftList), sonst undefined. */
export function dayPayNotice(
  dayShifts: Shift[],
  allShifts: Shift[],
  resolve: (shift: Shift) => ResolveOptions,
): SickCaseNotice | undefined {
  for (const s of dayShifts) {
    if (s.kind !== "krank") continue;
    const notice = shiftPayroll(s, { ...resolve(s), history: allShifts }).notice;
    if (notice) return notice;
  }
  return undefined;
}
