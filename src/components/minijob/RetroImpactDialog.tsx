/**
 * D3 (Owner R4): Bestätigung rückwirkender Auswirkungen vor dem Speichern.
 * Zeigt betroffene Monate mit Vorher/Nachher und aufgehobene O-2-Bestätigungen.
 * „Abbrechen“ speichert nichts; nur „Übernehmen“ führt die Änderung aus.
 */
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useT } from "@/lib/i18n";
import { formatEuro, monthNames } from "@/lib/minijob/calc";
import { monthLabel } from "@/lib/minijob/month-label";
import type { RetroImpact } from "@/lib/minijob/retro-impact";

/** "YYYY-MM-DD" → "DD.MM." (ohne Date-Parsing, zeitzonenfest). */
function dayLabel(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}.${m}.`;
}

export function RetroImpactDialog({
  impact,
  onConfirm,
  onCancel,
}: {
  /** null = geschlossen */
  impact: RetroImpact | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  return (
    <AlertDialog open={impact !== null} onOpenChange={(open) => (open ? undefined : onCancel())}>
      <AlertDialogContent data-testid="retro-impact-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("retro.title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("retro.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        {impact?.range ? (
          <div className="space-y-1 text-sm" data-testid="retro-impact-range">
            <p
              data-testid="retro-impact-range-row"
              data-days-before={impact.range.before.days}
              data-days-after={impact.range.after.days}
              data-before={impact.range.before.amount.toFixed(2)}
              data-after={impact.range.after.amount.toFixed(2)}
            >
              {t("retro.range", {
                daysBefore: String(impact.range.before.days),
                before: formatEuro(impact.range.before.amount),
                daysAfter: String(impact.range.after.days),
                after: formatEuro(impact.range.after.amount),
              })}
            </p>
            {impact.range.lost > 0 ? (
              <p
                className="text-amber-700 dark:text-amber-400"
                data-testid="retro-impact-range-lost"
                data-days={impact.range.lostDays.join(",")}
              >
                {t("retro.rangeLost", { days: impact.range.lostDays.map(dayLabel).join(", ") })}
              </p>
            ) : null}
          </div>
        ) : null}
        {impact?.months.length ? (
          <ul className="space-y-1 text-sm" data-testid="retro-impact-months">
            {impact.months.map((m) => (
              <li key={m.month} data-month={m.month} data-testid="retro-impact-row">
                <span className="font-medium">{monthLabel(m.month)}</span>
                {": "}
                {t("retro.row", { before: formatEuro(m.before), after: formatEuro(m.after) })}
              </li>
            ))}
          </ul>
        ) : null}
        {impact?.lapsedMonths.length ? (
          <p
            className="text-sm text-amber-700 dark:text-amber-400"
            data-testid="retro-impact-lapsed"
          >
            {t("retro.lapsed", { months: impact.lapsedMonths.map(monthLabel).join(", ") })}
          </p>
        ) : null}
        <AlertDialogFooter>
          {/* Schließen (Abbrechen, Esc) läuft genau einmal über onOpenChange. */}
          <AlertDialogCancel data-testid="retro-impact-cancel">
            {t("retro.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid="retro-impact-confirm"
            onClick={(event) => {
              // Nicht zusätzlich über onOpenChange als "Abbrechen" schließen;
              // der Aufrufer schließt durch impact = null.
              event.preventDefault();
              onConfirm();
            }}
          >
            {t("retro.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
