import type { LimitLevel } from "@/lib/minijob/limit-alert";

const RADIUS = 34;
const LENGTH = 2 * Math.PI * RADIUS;

/** Kompakter Fortschrittsring; über 100 % bleibt er voll, der Text zeigt den echten Wert. */
export function LimitRing({
  share,
  level,
  labelledBy,
}: {
  share: number;
  level: LimitLevel;
  labelledBy: string;
}) {
  const value = Math.min(100, Math.max(0, Math.round(share)));
  return (
    <div
      role="progressbar"
      aria-labelledby={labelledBy}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      data-level={level}
      className="relative size-24 shrink-0"
    >
      <svg viewBox="0 0 80 80" className="size-full -rotate-90" aria-hidden>
        <circle
          className="limit-ring-track stroke-muted"
          cx="40"
          cy="40"
          r={RADIUS}
          fill="none"
          strokeWidth="9"
        />
        <circle
          className="limit-ring-value"
          cx="40"
          cy="40"
          r={RADIUS}
          fill="none"
          strokeWidth="9"
          strokeLinecap={value > 0 ? "round" : "butt"}
          strokeDasharray={`${(value / 100) * LENGTH} ${LENGTH}`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-lg font-bold tabular-nums">
        {Math.round(share)} %
      </span>
    </div>
  );
}
