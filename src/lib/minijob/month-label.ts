import { monthNames } from "./calc";

/** "YYYY-MM" → "März 2026" (Hinweise zu betroffenen Monaten: O4 und Rückwirkungs-Dialog). */
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return `${monthNames()[(m ?? 1) - 1] ?? key} ${y}`;
}
