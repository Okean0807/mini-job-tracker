import { SpriteIcon } from "@/components/minijob/SpriteIcon";
import { useT } from "@/lib/i18n";
import { streetHouseLine } from "@/lib/minijob/arbeitsnachweis";
import { formatDate, formatEuro, formatHours, shiftBreakdown } from "@/lib/minijob/calc";
import { shiftPayroll } from "@/lib/minijob/payroll";
import { effectiveShiftRate } from "@/lib/minijob/rate";
import type { ResolveOptions } from "@/lib/minijob/resolve";
import { getEntryIndicatorClass } from "@/lib/minijob/shift-kind-style";
import { KIND_SPRITE } from "@/lib/minijob/sprite-ids";
import type { Job, Shift } from "@/lib/minijob/types";
import { cn } from "@/lib/utils";

interface ShiftListProps {
  shifts: Shift[];
  /** Alle Einträge (für Krankheitsfälle über Monatsgrenzen); Default = shifts. */
  history?: Shift[];
  jobs: Job[];
  resolve: (shift: Shift) => ResolveOptions;
  onSelect: (shift: Shift) => void;
}

export function ShiftList({ shifts, jobs, resolve, onSelect, history }: ShiftListProps) {
  const { t } = useT();

  if (shifts.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed bg-card/50 p-8 text-center">
        <SpriteIcon name="empty-shifts" className="mx-auto h-16 w-24 text-muted-foreground" />
        <p className="mt-3 text-sm text-muted-foreground">{t("list.empty")}</p>
      </div>
    );
  }

  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
      {shifts.map((s) => {
        const options = resolve(s);
        const b = shiftBreakdown(s, options);
        const pay = shiftPayroll(s, { ...options, history: history ?? shifts });
        const job = jobs.find((j) => j.id === s.jobId);
        const rate = effectiveShiftRate(s, { job, defaultRate: options.defaultRate });
        const street = streetHouseLine(s);
        const workCode = (s.workCode ?? "").trim();
        const locationLine = [street, workCode].filter(Boolean).join(" · ");
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onSelect(s)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60"
            >
              <span
                className={cn("h-10 w-1.5 shrink-0 rounded-full", getEntryIndicatorClass(s.kind))}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {formatDate(s.date)}
                  {job ? ` · ${job.name}` : ""}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  <SpriteIcon
                    name={KIND_SPRITE[s.kind]}
                    className="mr-1 inline-block size-3.5 align-[-0.15em]"
                  />
                  {s.kind === "arbeit"
                    ? `${s.start}–${s.end}${s.breakMinutes ? ` ${t("list.breakMinutes", { minutes: s.breakMinutes })}` : ""}`
                    : t(`kind.${s.kind}`)}
                  {` ${t("list.perHour", { amount: formatEuro(rate) })}`}
                </p>
                {locationLine ? (
                  <p className="truncate text-xs text-muted-foreground">{locationLine}</p>
                ) : null}
                {b.labels.length ? (
                  <p className="mt-1 text-[11px] font-medium text-primary">
                    {t("list.supplement", { labels: b.labels.join(", ") })}
                  </p>
                ) : null}
                {s.kind !== "arbeit" ? (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {pay.estimateSuppressed
                      ? t("sick.noEstimate.short")
                      : `${pay.paid ? t("pay.absencePaid") : t("pay.absenceUnpaid")} · ${t(`pay.reason.${pay.reason}`)}`}
                    {pay.paid && !pay.estimateSuppressed
                      ? ` · ${formatHours(pay.paidAbsenceHours)} ${t("pay.absenceHours")}`
                      : ""}
                    {pay.estimated && !pay.estimateSuppressed ? ` · ${t("pay.estimate")}` : ""}
                  </p>
                ) : null}
                {pay.notice ? (
                  <p
                    className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400"
                    data-testid="shift-pay-notice"
                    data-notice={pay.notice}
                  >
                    {t(`pay.notice.${pay.notice}`)}
                  </p>
                ) : null}
                {s.note ? (
                  <p className="mt-1 truncate text-xs text-muted-foreground">{s.note}</p>
                ) : null}
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold tabular-nums">{formatEuro(pay.earnings)}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {formatHours(s.kind === "arbeit" ? pay.workedHours : pay.paidAbsenceHours)}
                </p>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
