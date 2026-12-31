import { Pencil, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ShiftList } from "@/components/minijob/ShiftList";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { isAbsenceKind } from "@/lib/minijob/absence-range";
import { formatDate } from "@/lib/minijob/calc";
import type { ResolveOptions } from "@/lib/minijob/resolve";
import type { Job, Shift } from "@/lib/minijob/types";

const COLLAPSED_COUNT = 6;

interface MonthEntriesProps {
  monthLabel: string;
  /** Einträge des Monats, älteste zuerst. */
  shifts: Shift[];
  history: Shift[];
  jobs: Job[];
  resolve: (shift: Shift) => ResolveOptions;
  /** Im Kalender gewählter Tag; null = ganzer Monat. */
  day: string | null;
  onClearDay: () => void;
  onSelect: (shift: Shift) => void;
  /** Weiterer Eintrag für den Tag bzw. Zeitraum der Abwesenheit bearbeiten. */
  onEditDay: (date: string) => void;
}

/** Kompakte Liste: neueste zuerst, im Monat gekürzt, nach Tipp im Kalender nur dieser Tag. */
export function MonthEntries({
  monthLabel,
  shifts,
  history,
  jobs,
  resolve,
  day,
  onClearDay,
  onSelect,
  onEditDay,
}: MonthEntriesProps) {
  const { t } = useT();
  const [expanded, setExpanded] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (day) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [day]);

  const list = day ? shifts.filter((s) => s.date === day) : [...shifts].reverse();
  const shown = day || expanded ? list : list.slice(0, COLLAPSED_COUNT);
  const onlyAbsence = list.length > 0 && list.every((s) => isAbsenceKind(s.kind));

  return (
    <section ref={ref} data-testid="month-entries" className="scroll-mb-32 scroll-mt-16">
      <div className="mb-2 flex min-h-11 items-center justify-between gap-2">
        <h2 className="min-w-0 text-sm font-semibold text-muted-foreground">
          {day
            ? t("day.entries", { date: formatDate(day) })
            : t("dash.entriesInMonth", { month: monthLabel })}
        </h2>
        {day ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-11 shrink-0"
            data-testid="day-filter-clear"
            onClick={onClearDay}
          >
            <X className="size-4" aria-hidden /> {t("day.showAll")}
          </Button>
        ) : null}
      </div>
      <ShiftList
        shifts={shown}
        history={history}
        jobs={jobs}
        resolve={resolve}
        onSelect={onSelect}
      />
      {day ? (
        <Button
          variant="outline"
          className="mt-2 h-11 w-full"
          data-testid="day-edit"
          onClick={() => onEditDay(day)}
        >
          {onlyAbsence ? (
            <Pencil className="size-4" aria-hidden />
          ) : (
            <Plus className="size-4" aria-hidden />
          )}
          {t(onlyAbsence ? "day.editAbsence" : "day.add")}
        </Button>
      ) : list.length > COLLAPSED_COUNT ? (
        <Button
          variant="ghost"
          className="mt-1 h-11 w-full text-primary"
          aria-expanded={expanded}
          data-testid="entries-toggle"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t("list.showLess") : t("list.showAllCount", { count: list.length })}
        </Button>
      ) : null}
    </section>
  );
}
