import { useId, useState } from "react";

import { useT } from "@/lib/i18n";
import { formatEuro } from "@/lib/minijob/calc";
import { limitLevel } from "@/lib/minijob/limit-alert";
import type { LimitUsage } from "@/lib/minijob/limits";
import { whatIf, WHAT_IF_HOURS, type WhatIfBasis } from "@/lib/minijob/what-if";
import { cn } from "@/lib/utils";

const RADIUS = 68;
const CIRCLE = 2 * Math.PI * RADIUS;
/** Offener Bogen von 270°, die Lücke liegt unten. */
const ARC = CIRCLE * 0.75;

const arc = (share: number) => {
  const length = (Math.min(100, Math.max(0, share)) / 100) * ARC;
  return { strokeDasharray: `${length} ${CIRCLE}`, strokeLinecap: "round" as const };
};
const CIRCLE_PROPS = { cx: 80, cy: 80, r: RADIUS, fill: "none", strokeWidth: 13 };

interface LimitDialProps {
  usage: LimitUsage;
  /** ID des Kartentitels, Teil des Namens der Anzeige. */
  titleId: string;
  /** Ohne Angabe (kein offener Minijob, vergangener Monat) entfällt „Was wäre wenn?“. */
  basis?: WhatIfBasis | null | undefined;
}

/** Zifferblatt der Monatsgrenze mit lokaler Vorschau; schreibt nie in den Speicher. */
export function LimitDial({ usage, titleId, basis }: LimitDialProps) {
  const { t } = useT();
  const labelId = useId();
  const [hours, setHours] = useState<number | null>(null);
  const share = usage.earningsShare;
  const preview = basis && hours !== null ? whatIf(usage, basis.rate, hours) : null;
  const level = preview?.level ?? limitLevel(share);

  return (
    <div data-testid="limit-dial">
      <div
        role="progressbar"
        aria-labelledby={`${labelId} ${titleId}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.max(0, Math.round(share)))}
        aria-valuetext={`${Math.round(share)} %, ${formatEuro(usage.earnings)} / ${formatEuro(usage.earningsLimit)}`}
        data-level={limitLevel(share)}
        className="limit-dial relative mx-auto mt-1 aspect-square w-48 max-w-full"
      >
        <svg viewBox="0 0 160 160" className="size-full rotate-[135deg]" aria-hidden>
          <circle
            {...CIRCLE_PROPS}
            className="limit-ring-track stroke-muted"
            strokeLinecap="round"
            strokeDasharray={`${ARC} ${CIRCLE}`}
          />
          {preview ? (
            <circle
              {...CIRCLE_PROPS}
              {...arc(preview.share)}
              className="limit-ring-preview"
              data-level={level}
              data-testid="limit-dial-preview"
            />
          ) : null}
          {share > 0 ? (
            <circle {...CIRCLE_PROPS} {...arc(share)} className="limit-ring-value" />
          ) : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <span id={labelId} className="px-3 text-xs text-muted-foreground">
            {t("limit.earnings")}
          </span>
          <span className="text-2xl font-extrabold tracking-tight tabular-nums">
            {formatEuro(usage.earnings)}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">
            / {formatEuro(usage.earningsLimit)}
          </span>
          <span className="mt-1 text-sm font-semibold tabular-nums">{Math.round(share)} %</span>
        </div>
      </div>
      <p className="-mt-3 text-center text-sm tabular-nums">
        {t("limit.leftAmount", { amount: formatEuro(usage.earningsLeft) })}
      </p>

      {basis ? (
        <div className="mt-3" data-testid="what-if">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-sm font-medium">{t("whatif.title")}</span>
            <span className="flex gap-1.5" role="group" aria-label={t("whatif.title")}>
              {WHAT_IF_HOURS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={hours === n}
                  aria-label={t("whatif.chip", { hours: n })}
                  data-testid={`what-if-${n}`}
                  onClick={() => setHours(hours === n ? null : n)}
                  className={cn(
                    "h-11 min-w-12 rounded-full border px-2.5 text-sm font-semibold tabular-nums",
                    hours === n
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-muted-foreground/40",
                  )}
                >
                  +{n} h
                </button>
              ))}
            </span>
          </div>
          <div role="status" className="text-center">
            {preview && hours !== null ? (
              <div className="mt-2 space-y-0.5 text-xs" data-testid="what-if-result">
                <p className="text-sm font-semibold tabular-nums">
                  {t("whatif.forecast", { hours })}: {formatEuro(preview.projected)}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  {basis.job.name} · {hours} h × {formatEuro(basis.rate)} = +
                  {formatEuro(preview.extra)}
                  {preview.includesPlanned ? ` · ${t("whatif.planned")}` : ""}
                </p>
                <p
                  className={cn(
                    "tabular-nums",
                    preview.exceeded
                      ? "font-medium text-[color:var(--limit-near-text)]"
                      : "text-muted-foreground",
                  )}
                  data-exceeded={preview.exceeded}
                >
                  {preview.exceeded
                    ? t("whatif.over", {
                        amount: formatEuro(preview.overBy),
                        limit: formatEuro(usage.earningsLimit),
                      })
                    : t("whatif.left", { amount: formatEuro(preview.left) })}
                </p>
                <p className="text-muted-foreground">{t("whatif.hint")}</p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
