import { Pencil, Star } from "lucide-react";

import { JobBadge } from "@/components/minijob/JobBadge";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/lib/i18n";
import { formatEuro, formatHours } from "@/lib/minijob/calc";
import { needsEmploymentTypeReview } from "@/lib/minijob/legal/employment";
import { weeklyPlanHours } from "@/lib/minijob/schedule";
import type { Job } from "@/lib/minijob/types";
import { cn } from "@/lib/utils";

interface JobWalletCardProps {
  job: Job;
  rate: number;
  isDefault: boolean;
  monthLabel: string;
  hours: number;
  earnings: number;
  entries: number;
  onEdit: () => void;
  onMakeDefault: () => void;
}

export function JobWalletCard({
  job,
  rate,
  isDefault,
  monthLabel,
  hours,
  earnings,
  entries,
  onEdit,
  onMakeDefault,
}: JobWalletCardProps) {
  const { t } = useT();
  return (
    <article
      aria-label={job.name}
      data-testid="job-card"
      className={cn(
        "relative overflow-hidden rounded-3xl border bg-card shadow-card",
        job.archived && "opacity-80",
      )}
    >
      <span
        className="absolute inset-y-0 left-0 w-1.5"
        style={{ backgroundColor: job.color }}
        aria-hidden
      />
      <div className="py-4 pl-5 pr-4">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
          <JobBadge job={job} className="size-11" />
          {/* Passt das längste Wort nicht neben den Satz, rückt der Satz in die nächste Zeile. */}
          <div className="max-w-[calc(100%-3.5rem)] flex-1">
            <h2 className="font-semibold leading-snug break-words">{job.name}</h2>
            <p className="text-xs text-muted-foreground">
              {t("mode." + job.mode)}
              {job.mode === "fest"
                ? ` · ${t("job.hoursPerWeek", { hours: weeklyPlanHours(job).toFixed(1) })}`
                : ""}
              {" · "}
              {t(entries === 1 ? "job.entries_one" : "job.entries_other", { count: entries })}
            </p>
          </div>
          <p className="ml-auto shrink-0 text-right text-lg font-bold tabular-nums">
            {formatEuro(rate)}
            <span className="block text-xs font-normal text-muted-foreground">
              {t("job.perHour")}
            </span>
          </p>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <Badge variant={job.archived ? "outline" : "secondary"} data-testid="job-status">
            {t(job.archived ? "job.statusArchived" : "job.statusActive")}
          </Badge>
          {isDefault ? <Badge variant="outline">{t("job.default")}</Badge> : null}
          {needsEmploymentTypeReview(job) ? (
            <Badge variant="outline" className="border-accent text-accent-foreground">
              {t("job.employmentTypeMissing")}
            </Badge>
          ) : null}
        </div>

        <dl className="large-stack mt-3 grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs text-muted-foreground">
              {t("job.hoursIn", { month: monthLabel })}
            </dt>
            <dd className="font-semibold tabular-nums">{formatHours(hours)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              {t("job.earnedIn", { month: monthLabel })}
            </dt>
            <dd className="font-semibold tabular-nums">{formatEuro(earnings)}</dd>
          </div>
        </dl>

        <div className="mt-3 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 border-t pt-2">
          {isDefault || job.archived ? null : (
            <button
              type="button"
              onClick={onMakeDefault}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium"
            >
              <Star className="size-4" aria-hidden />
              {t("job.makeDefault")}
            </button>
          )}
          <button
            type="button"
            onClick={onEdit}
            data-testid="job-edit"
            aria-label={`${job.name}: ${t("action.edit")}`}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-muted px-3 text-sm font-medium"
          >
            <Pencil className="size-4" aria-hidden />
            {t("action.edit")}
          </button>
        </div>
      </div>
    </article>
  );
}
