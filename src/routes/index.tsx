import { hasPlannedEntries } from "@/components/minijob/planned-entries";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Clock, Euro, LayoutGrid, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";

import { DashboardCustomizer } from "@/components/minijob/DashboardCustomizer";
import { TodayImportantCard } from "@/components/minijob/TodayImportantCard";
import { GoalsCard } from "@/components/minijob/GoalsCard";
import { OrdersCard } from "@/components/minijob/OrdersCard";
import { LimitCard } from "@/components/minijob/LimitCard";
import { LegalForecastCard } from "@/components/minijob/LegalForecastCard";
import { TimeAccountCard } from "@/components/minijob/TimeAccountCard";
import { PaydayCard } from "@/components/minijob/PaydayCard";
import { InsightsCard } from "@/components/minijob/InsightsCard";
import { CollapsibleCard } from "@/components/minijob/CollapsibleCard";
import { MonthCalendar } from "@/components/minijob/MonthCalendar";
import { MonthEntries } from "@/components/minijob/MonthEntries";
import { RepeatShiftTile } from "@/components/minijob/RepeatShiftTile";
import { AbsenceDialog } from "@/components/minijob/AbsenceDialog";
import { ShiftDialog } from "@/components/minijob/ShiftDialog";
import {
  SickConfirmationLapsedNotice,
  SickRecalcNotice,
} from "@/components/minijob/SickRecalcNotice";
import { SpriteIcon } from "@/components/minijob/SpriteIcon";
import { StatCard } from "@/components/minijob/StatCard";
import { WorkTimer } from "@/components/minijob/WorkTimer";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import {
  formatEuro,
  formatHours,
  isoDate,
  monthNames,
  shiftsInMonth,
  shiftsInYear,
} from "@/lib/minijob/calc";
import { sortProofShifts } from "@/lib/minijob/arbeitsnachweis";
import { payrollTotals } from "@/lib/minijob/payroll";
import {
  lapsedWithout,
  sanitizeLapsedMonths,
  withSickConfirmations,
} from "@/lib/minijob/sick-confirmation";
import { activeWidgets, spanClass, widgetSize } from "@/lib/minijob/dashboard";
import { goalsProgress } from "@/lib/minijob/goals";
import { buildInsights } from "@/lib/minijob/insights";
import { monthUsage, yearUsage } from "@/lib/minijob/limits";
import { legalIncomeForMonth } from "@/lib/minijob/service";
import { isAbsenceKind, type AbsenceKind } from "@/lib/minijob/absence-range";
import { monthTimeAccount } from "@/lib/minijob/fest-time-account";
import { jobsApplyMinijobLimit, primaryWorkMode } from "@/lib/minijob/work-mode";
import { effectiveLimitShares, limitAlertLevel } from "@/lib/minijob/limit-alert";
import {
  activityOptions,
  limitReliabilityFlags,
  limitReliabilityMonths,
  statusUnreliable,
} from "@/lib/minijob/multi-minijob";
import { payPeriods } from "@/lib/minijob/payday";
import { makeResolver } from "@/lib/minijob/resolve";
import { updateSettings, useAppData } from "@/lib/minijob/store";
import { whatIfBasis } from "@/lib/minijob/what-if";
import type { Shift, WidgetId } from "@/lib/minijob/types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MiniJob Tracker – Arbeitszeiten & Verdienst erfassen" },
      {
        name: "description",
        content:
          "Arbeitszeiten per Timer oder Kalender erfassen, Zuschläge und Verdienst automatisch berechnen – mit Jobs, Statistiken und Export.",
      },
      { property: "og:title", content: "MiniJob Tracker – Arbeitszeiten & Verdienst erfassen" },
      {
        property: "og:description",
        content: "Arbeitszeiten per Timer oder Kalender erfassen, Zuschläge und Verdienst automatisch berechnen – mit Jobs, Statistiken und Export.",
      },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { t } = useT();
  const { shifts, jobs, customers, projects, payments, goals, orders, objects, settings, timer } = useAppData();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [absenceOpen, setAbsenceOpen] = useState(false);
  const [absenceSeed, setAbsenceSeed] = useState<Shift | null>(null);
  const [absenceKind, setAbsenceKind] = useState<AbsenceKind>("urlaub");
  const [selectedDate, setSelectedDate] = useState(isoDate(now));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [dayFilter, setDayFilter] = useState<string | null>(null);

  const resolve = useMemo(() => makeResolver(jobs, settings), [jobs, settings]);
  const monthShifts = useMemo(() => sortProofShifts(shiftsInMonth(shifts, year, month)), [shifts, year, month]);
  const yearShifts = useMemo(() => shiftsInYear(shifts, year), [shifts, year]);
  const insights = useMemo(
    () => buildInsights(shifts, year, month, resolve),
    [shifts, year, month, resolve],
  );

  const monthTotals = useMemo(
    () => payrollTotals(monthShifts, resolve, shifts),
    [monthShifts, resolve, shifts],
  );
  const yearTotals = useMemo(
    () => payrollTotals(yearShifts, resolve, shifts),
    [yearShifts, resolve, shifts],
  );
  // D2 (UI only): Verdienst zählt alle Monatseinträge, die Grenze nur bis heute.
  const monthHasPlanned = useMemo(() => hasPlannedEntries(monthShifts), [monthShifts]);
  const hours = monthTotals.workedHours;
  const earnings = monthTotals.earnings;
  const yearEarnings = yearTotals.earnings;
  const avg = hours > 0 ? monthTotals.workEarnings / hours : 0;
  const monthLimit = useMemo(
    () => monthUsage(shifts, resolve, settings, year, month),
    [shifts, resolve, settings, year, month],
  );
  const yearLimit = useMemo(
    () => yearUsage(shifts, resolve, settings, year),
    [shifts, resolve, settings, year],
  );
  const legalForecast = useMemo(
    () => legalIncomeForMonth(year, month),
    [year, month, shifts, jobs, settings, resolve],
  );
  const goalList = useMemo(
    () => goalsProgress(goals, shifts, jobs, resolve),
    [goals, shifts, jobs, resolve],
  );
  const periods = useMemo(
    () => payPeriods(jobs, shifts, payments, resolve, year, month),
    [jobs, shifts, payments, resolve, year, month],
  );
  const limitShare = monthLimit.share;
  const yearShare = yearLimit.share;
  const appliesMinijobLimit = jobsApplyMinijobLimit(jobs);
  // B3-1/O4: Flags für den BETRACHTETEN Monat/Jahr/Prognosezeitraum – jede
  // Karte und der Banner nutzen den Flag ihres eigenen Zeitraums.
  const multiMinijob = useMemo(
    () => limitReliabilityFlags(jobs, shifts, year, month, activityOptions(settings)),
    [jobs, shifts, year, month, settings],
  );
  const multiMinijobMonths = useMemo(
    () => limitReliabilityMonths(jobs, shifts, year, month, activityOptions(settings)),
    [jobs, shifts, year, month, settings],
  );
  const multiMinijobMonth = multiMinijob.month;
  const multiMinijobYear = multiMinijob.year;
  // Owner R5 (Variante B): "nicht sicher bestimmbar" unterdrückt den Status wie O4.
  const unreliable = statusUnreliable(multiMinijob);
  const limitAlert = limitAlertLevel(appliesMinijobLimit, limitShare, yearShare, unreliable);
  const alertShares = effectiveLimitShares(limitShare, yearShare, unreliable);
  const workMode = primaryWorkMode(jobs, settings.activeJobId);
  const isFest = workMode === "fest";
  const isSelf = workMode === "selbststaendig";
  const festJob =
    jobs.find((j) => j.id === settings.activeJobId && j.mode === "fest" && !j.archived) ??
    jobs.find((j) => j.mode === "fest" && !j.archived);
  const timeAccount = useMemo(() => {
    if (!festJob) return null;
    return monthTimeAccount(festJob, year, month, shifts, settings.bundesland);
  }, [festJob, year, month, shifts, settings.bundesland]);
  const monthLabel = monthNames()[month] ?? "";
  const ui = settings.uiMode;
  const isPastMonth = year * 12 + month < now.getFullYear() * 12 + now.getMonth();
  const simulation = useMemo(() => whatIfBasis({ jobs, settings }), [jobs, settings]);

  function openNew(date: string) {
    setSelectedDate(date);
    setEditingId(null);
    setDialogOpen(true);
  }

  function requestAbsence(kind: AbsenceKind, date: string) {
    setSelectedDate(date);
    setAbsenceSeed(null);
    setAbsenceKind(kind);
    setDialogOpen(false);
    setAbsenceOpen(true);
  }

  function openEdit(shift: Shift) {
    if (typeof shift?.id !== "string" || shift.id.length === 0) return;
    setSelectedDate(shift.date);
    setEditingId(shift.id);
    setDialogOpen(true);
  }

  /** Weiterer Eintrag für den Tag – oder, wenn dort nur Abwesenheit steht, deren Zeitraum. */
  function editDay(date: string) {
    const dayShifts = shifts.filter((s) => s.date === date);
    if (dayShifts.length === 0) {
      openNew(date);
      return;
    }
    // Nur Abwesenheit(en): bestehendes Absence-Edit. Arbeit oder Mix → neuer Eintrag
    // (mehrere Intervalle am selben Tag). Bearbeiten bleibt über ShiftList.
    const hasArbeitOrOther = dayShifts.some((s) => !isAbsenceKind(s.kind));
    if (!hasArbeitOrOther) {
      const absence = dayShifts.find((s) => isAbsenceKind(s.kind));
      if (absence) {
        setAbsenceSeed(absence);
        setAbsenceOpen(true);
        return;
      }
    }
    openNew(date);
  }

  // Bearbeiten über die stabile Shift.id (aktueller Stand aus dem Store).
  const editing = editingId ? (shifts.find((s) => s.id === editingId) ?? null) : null;

  const dash = settings.dashboard;
  const bento = settings.designStyle === "bento";
  const active = activeWidgets(dash, ui);
  // Oben: Monatsgrenze, dann Schnellaktionen, Angepinntes (Bento: Kennzahlen), Kalender, Liste.
  // Alles Übrige steht eingeklappt darunter; ausgeblendete Widgets bleiben ausgeblendet.
  const heroWidgets: WidgetId[] = active.filter((id) => id === "limitMonth");
  const rest = active.filter((id) => !heroWidgets.includes(id) && id !== "timer");
  const isMain = (id: WidgetId) =>
    id === "calendar" ||
    id === "shifts" ||
    (bento && id === "stats") ||
    dash.pinned.includes(id);
  const mainWidgets = rest.filter(isMain);
  const showForecast = rest.includes("legalForecast") && !isMain("legalForecast");
  const moreWidgets = rest.filter((id) => !isMain(id) && id !== "legalForecast");

  const widgetNodes: Record<WidgetId, React.ReactNode> = {
    timer: <WorkTimer timer={timer} jobs={jobs} settings={settings} />,
    stats: (
      <section className="large-tiles grid grid-cols-2 gap-3" aria-label={t("dash.monthOverview")}>
        <StatCard
          label={t("dash.earnings")}
          value={formatEuro(earnings)}
          hint={
            monthHasPlanned
              ? `${monthLabel} ${year} · ${t("dash.includesPlanned")}`
              : `${monthLabel} ${year}`
          }
          icon={Euro}
          highlight
        />
        <StatCard
          label={t("dash.hours")}
          value={formatHours(hours)}
          hint={t("dash.inMonth")}
          icon={Clock}
        />
        {widgetSize(dash, "stats") === "small" ? null : (
          <>
            <StatCard
              label={t("dash.avgRate")}
              value={formatEuro(avg)}
              hint={t("dash.avgRateHint", { count: monthShifts.length })}
              icon={TrendingUp}
            />
            <StatCard
              label={t("dash.limit")}
              value={
                appliesMinijobLimit && !unreliable.month ? `${Math.round(limitShare)} %` : "—"
              }
              hint={
                !appliesMinijobLimit
                  ? t("limit.notApplicable")
                  : multiMinijobMonth
                    ? t("limit.multipleMinijobs")
                    : unreliable.month
                      ? t("limit.o4Uncertain")
                      : t("dash.ofAmount", { amount: formatEuro(monthLimit.earningsLimit) })
              }
              icon={Euro}
            />
          </>
        )}
      </section>
    ),
    limitMonth: (
      <LimitCard
        key={`${year}-${month}`}
        usage={monthLimit}
        scopeLabel={`${t("limit.month")} · ${monthLabel}`}
        rate={settings.defaultRate}
        auto={settings.hoursLimitAuto || settings.hoursLimitMonthly <= 0}
        notApplicable={!appliesMinijobLimit}
        multipleMinijobs={multiMinijobMonth}
        o4Uncertain={!!multiMinijob.monthUncertain}
        actualOnlyNote={monthHasPlanned}
        hero={bento ? "dark" : "plain"}
        whatIfBasis={isPastMonth ? null : simulation}
      />
    ),
    legalForecast: (
      <LegalForecastCard
        forecast={legalForecast.rolling}
        multipleMinijobs={multiMinijob.forecast}
        affectedMonths={multiMinijobMonths.forecast}
        o4Uncertain={!!multiMinijob.forecastUncertain}
        uncertainMonths={multiMinijobMonths.forecastUncertain}
      />
    ),
    limitYear: (
      <LimitCard
        usage={yearLimit}
        scopeLabel={`${t("limit.year")} · ${year}`}
        rate={settings.defaultRate}
        auto={settings.hoursLimitAuto || settings.hoursLimitMonthly <= 0}
        notApplicable={!appliesMinijobLimit}
        multipleMinijobs={multiMinijobYear}
        affectedMonths={multiMinijobMonths.year}
        causedByOtherMonths={multiMinijobYear && !multiMinijobMonth}
        o4Uncertain={!!multiMinijob.yearUncertain}
        uncertainMonths={multiMinijobMonths.yearUncertain}
      />
    ),
    payday: <PaydayCard periods={periods} />,
    goals: <GoalsCard goals={goalList} jobs={jobs} />,
    insights: <InsightsCard insights={insights} month={month} year={year} />,
    calendar: (
      <MonthCalendar
        year={year}
        month={month}
        shifts={shifts}
        jobs={jobs}
        bundesland={settings.bundesland}
        resolve={resolve}
        onChangeMonth={(y, m) => {
          setYear(y);
          setMonth(m);
          setDayFilter(null);
        }}
        selectedDate={dayFilter}
        onSelectDay={(date) => {
          if (!active.includes("shifts") || !shifts.some((s) => s.date === date)) {
            setDayFilter(null);
            editDay(date);
            return;
          }
          setDayFilter(dayFilter === date ? null : date);
        }}
      />
    ),
    shifts: (
      <MonthEntries
        monthLabel={monthLabel}
        shifts={monthShifts}
        history={shifts}
        jobs={jobs}
        resolve={resolve}
        day={dayFilter}
        onClearDay={() => setDayFilter(null)}
        onSelect={openEdit}
        onEditDay={editDay}
      />
    ),
  };

  return (
    <main className="mx-auto max-w-lg px-4 pt-6">
      <header className="mb-5 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <SpriteIcon name="mascot-clock" className="size-11" />
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{t("app.greeting")}</p>
            <h1 className="text-2xl font-extrabold tracking-tight">{t("app.name")}</h1>
          </div>
        </div>
        <Button
          variant="outline"
          size="icon"
          aria-label={t("dash.customize")}
          onClick={() => setCustomizeOpen(true)}
        >
          <LayoutGrid className="size-5" />
        </Button>
      </header>

      {limitAlert === "over" ? (
        <LimitBanner
          tone="over"
          text={
            alertShares.month >= 100
              ? t("dash.limitMonthOver", { amount: formatEuro(monthLimit.earningsLimit) })
              : t("dash.limitYearOver", { amount: formatEuro(yearLimit.earningsLimit) })
          }
          detail={t("dash.limitOverExplain")}
          disclaimer={t("dash.limitDisclaimer")}
        />
      ) : limitAlert === "near" ? (
        <LimitBanner
          tone="near"
          text={t("dash.limitNear", {
            percent: Math.round(Math.max(alertShares.month, alertShares.year)),
          })}
        />
      ) : null}

      {jobs.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed p-5 text-center">
          <SpriteIcon name="empty-jobs" className="mx-auto mb-2 h-16 w-24 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t("dash.noJobsHint")}</p>
          <Button asChild className="mt-3">
            <Link to="/jobs">{t("dash.createJob")}</Link>
          </Button>
        </div>
      ) : null}

      {/* O-2: Neuberechnung nur nach ausdrücklicher Bestätigung (DECISIONS R2/R3). */}
      <SickConfirmationLapsedNotice
        months={sanitizeLapsedMonths(settings.sickConfirmationsLapsed)}
        onDismiss={() => updateSettings({ sickConfirmationsLapsed: [] })}
      />
      <SickRecalcNotice
        shifts={shifts}
        resolve={resolve}
        onConfirm={(months) =>
          updateSettings({
            sickContinuousConfirmations: withSickConfirmations(
              settings.sickContinuousConfirmations,
              months,
              shifts,
              jobs,
            ),
            sickConfirmationsLapsed: lapsedWithout(settings.sickConfirmationsLapsed, months),
          })
        }
      />

      {heroWidgets.length > 0 ? (
        <div className="mt-4 grid grid-cols-2 items-start gap-3" data-testid="month-hero">
          {heroWidgets.map((id) => (
            <div key={id} className="col-span-2">
              {widgetNodes[id]}
            </div>
          ))}
        </div>
      ) : null}

      <div className="large-stack mt-3 grid grid-cols-2 gap-3" data-testid="quick-actions">
        <RepeatShiftTile />
        {active.includes("timer") ? widgetNodes.timer : null}
      </div>

      <div className="mt-4">
        <TodayImportantCard
          shifts={shifts}
          jobs={jobs}
          payments={payments}
          settings={settings}
          resolve={resolve}
          monthUsage={monthLimit}
          yearUsage={yearLimit}
          limitFlags={unreliable}
          onNewEntry={() => openNew(isoDate(new Date()))}
          compact
        />
      </div>

      {isSelf ? (
        <div className="mt-4 grid grid-cols-2 items-start gap-3">
          <OrdersCard orders={orders} jobs={jobs} payments={payments} />
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-2 items-start gap-3">
        {mainWidgets.map((id) => (
          <div key={id} className={spanClass(widgetSize(dash, id))}>
            {widgetNodes[id]}
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {isFest && timeAccount ? (
          <TimeAccountCard account={timeAccount} monthLabel={monthLabel} year={year} />
        ) : null}
        {showForecast ? widgetNodes.legalForecast : null}
        {moreWidgets.length > 0 ? (
          <CollapsibleCard title={t("dash.moreReports")} testId="more-reports" bare>
            <div className="grid grid-cols-2 items-start gap-3">
              {moreWidgets.map((id) => (
                <div key={id} className={spanClass(widgetSize(dash, id))}>
                  {widgetNodes[id]}
                </div>
              ))}
            </div>
          </CollapsibleCard>
        ) : null}
      </div>

      <DashboardCustomizer
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        config={dash}
      />

      <ShiftDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        date={selectedDate}
        shift={editing}
        shiftId={editingId}
        jobs={jobs}
        customers={customers}
        projects={projects}
        settings={settings}
        objects={objects}
        history={shifts}
        onRequestAbsence={requestAbsence}
      />

      <AbsenceDialog
        open={absenceOpen}
        onOpenChange={setAbsenceOpen}
        jobs={jobs}
        shifts={shifts}
        seed={absenceSeed}
        defaultFrom={selectedDate}
        defaultKind={absenceKind}
        activeJobId={settings.activeJobId}
      />
    </main>
  );
}

function LimitBanner({
  tone,
  text,
  detail,
  disclaimer,
}: {
  tone: "near" | "over";
  text: string;
  detail?: string;
  disclaimer?: string;
}) {
  return (
    <div
      className={
        tone === "over"
          ? "mt-4 flex items-start gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          : "mt-4 flex items-start gap-2 rounded-2xl border border-accent bg-accent/20 p-3 text-sm text-accent-foreground"
      }
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1.5">
        <p className="font-medium">{text}</p>
        {detail ? <p className="text-xs leading-relaxed">{detail}</p> : null}
        {disclaimer ? <p className="text-xs leading-relaxed">{disclaimer}</p> : null}
      </div>
    </div>
  );
}
