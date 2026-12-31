import { AlertTriangle, CheckCircle2 } from "lucide-react";

import { CollapsibleCard } from "@/components/minijob/CollapsibleCard";
import { monthLabel } from "@/lib/minijob/month-label";
import { formatEuro } from "@/lib/minijob/calc";
import { evaluateRollingWarning } from "@/lib/minijob/legal";
import type { Rolling12ForecastResult } from "@/lib/minijob/legal/rolling";
import { useT } from "@/lib/i18n";

interface LegalForecastCardProps {
  forecast: Rolling12ForecastResult;
  /**
   * B3-1/O4: Hauptbeschäftigung + mehrere Minijobs im Prognosezeitraum.
   * Dann kein Status ("OK"/überschritten) und keine Grenzwerte – nur Hinweis
   * und die Summe zur Information.
   */
  multipleMinijobs?: boolean;
  /** D6: Monate im Rückblickzeitraum, die den Hinweis auslösen. */
  affectedMonths?: readonly string[];
  /** Owner R5 (Variante B): Konstellation im Rückblick nicht sicher bestimmbar. */
  o4Uncertain?: boolean;
  uncertainMonths?: readonly string[];
}

/**
 * Forecast-only legal warning surface.
 * It deliberately distinguishes projected income from actual income and
 * does not classify a forecast exceedance as legally permissible.
 */
export function LegalForecastCard({
  forecast,
  multipleMinijobs,
  affectedMonths,
  o4Uncertain,
  uncertainMonths,
}: LegalForecastCardProps) {
  const { t } = useT();
  if (multipleMinijobs || o4Uncertain) {
    return (
      <section
        className="rounded-2xl border bg-card p-4 shadow-card"
        aria-label={t("legalForecast.title")}
        data-testid={
          multipleMinijobs ? "legal-forecast-multiple-minijobs" : "legal-forecast-o4-uncertain"
        }
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("legalForecast.title")}
          </p>
          <AlertTriangle className="size-5 shrink-0 text-amber-600" aria-hidden />
        </div>
        <div className="mt-3 space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/5 p-2.5">
          <p className="text-sm font-semibold">
            {t(multipleMinijobs ? "limit.multipleMinijobs" : "limit.o4Uncertain")}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(multipleMinijobs ? "limit.multipleMinijobsHint" : "limit.o4UncertainHint")}
          </p>
        </div>
        {multipleMinijobs && affectedMonths?.length ? (
          <p className="mt-2 text-xs text-muted-foreground" data-testid="forecast-o4-months">
            {t("limit.multipleMinijobsMonths", {
              months: affectedMonths.map(monthLabel).join(", "),
            })}
          </p>
        ) : null}
        {uncertainMonths?.length ? (
          <p
            className="mt-1 text-xs text-muted-foreground"
            data-testid="forecast-o4-uncertain-months"
          >
            {t("limit.o4UncertainMonths", { months: uncertainMonths.map(monthLabel).join(", ") })}
          </p>
        ) : null}
        <p className="mt-1 text-xs text-muted-foreground" data-testid="forecast-o4-basis">
          {t("limit.multipleMinijobsForecastBasis")}
        </p>
        <p className="mt-2 text-xs text-muted-foreground tabular-nums">
          {t("limit.multipleMinijobsSum", { amount: formatEuro(forecast.projectedEarnings) })}
        </p>
      </section>
    );
  }
  const projected = forecast.projectedEarnings;
  const regular = forecast.regularLimit;
  const maximum = forecast.maximumAllowedIncome;
  const assessment = evaluateRollingWarning(forecast);
  const critical = assessment.status === "MAXIMUM_EXCEEDED";
  const warning = assessment.status === "REGULAR_LIMIT_EXCEEDED" || assessment.status === "UNPREDICTABLE_EXCEEDANCE_POSSIBLE";

  const statusText = (() => {
    switch (assessment.status) {
      case "MAXIMUM_EXCEEDED":
        return t("legalForecast.statusMaximum");
      case "REGULAR_LIMIT_EXCEEDED":
        return t("legalForecast.statusRegularExceeded");
      case "UNPREDICTABLE_EXCEEDANCE_POSSIBLE":
        return t("legalForecast.statusSpecialPossible");
      case "NEAR_LIMIT":
        return t("legalForecast.statusNear", { percent: Math.round(assessment.ratio * 100) });
      default:
        return t("legalForecast.statusOk");
    }
  })();

  const rows = [
    [t("legalForecast.projected"), formatEuro(projected)],
    [t("legalForecast.regular"), formatEuro(regular)],
    [t("legalForecast.maximum"), formatEuro(maximum)],
    [t("legalForecast.specialMonths"), String(forecast.unpredictableMonths)],
  ] as const;

  return (
    <CollapsibleCard
      title={t("legalForecast.title")}
      testId="legal-forecast"
      icon={
        critical || warning ? (
          <AlertTriangle className="size-5 shrink-0 text-destructive" aria-hidden />
        ) : (
          <CheckCircle2 className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        )
      }
      summary={
        <>
          <span className="font-semibold text-card-foreground">
            {formatEuro(projected)} / {formatEuro(regular)}
          </span>{" "}
          · {statusText}
        </>
      }
    >
      <p className="text-xs text-muted-foreground">{t("legalForecast.subtitle")}</p>
      <dl className="mt-1 divide-y text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("legalForecast.remainingSpecialMonths", { count: assessment.remainingSpecialMonths })}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        {t("legalForecast.disclaimer")}
      </p>
    </CollapsibleCard>
  );
}
