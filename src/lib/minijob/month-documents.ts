import { exportArbeitsnachweisPdf } from "./arbeitsnachweis";
import { monthNames, shiftsInMonth } from "./calc";
import { DOCUMENT_LOCALE, td } from "./document-i18n";
import { exportPdf, exportXlsx, sickExportFields } from "./export";
import { sollHoursFor } from "./hours-summary";
import type { AppData } from "./types";
import { exportWorkReportPdf } from "./worklog";

export type MonthDocumentKind = "worklog" | "proof" | "pdf" | "xlsx";

/** Monatsdokument erzeugen, herunterladen und in „Dokumente“ ablegen; false = keine Einträge. */
export function createMonthDocument(
  kind: MonthDocumentKind,
  { shifts, jobs, settings }: Pick<AppData, "shifts" | "jobs" | "settings">,
  { year, month, jobId }: { year: number; month: number; jobId?: string | undefined },
): boolean {
  const all = shiftsInMonth(shifts, year, month);
  const list = jobId ? all.filter((s) => s.jobId === jobId) : all;
  if (list.length === 0) return false;
  if (kind === "worklog") {
    exportWorkReportPdf(list, {
      jobs,
      month: `${monthNames(DOCUMENT_LOCALE)[month] ?? ""} ${year}`,
      includePhotos: true,
    });
    return true;
  }
  if (kind === "proof") {
    exportArbeitsnachweisPdf(list, {
      jobs,
      month,
      year,
      employeeName: settings.employeeName ?? "",
      customCodes: settings.workCodes ?? [],
      ...(jobs.length === 1 && jobs[0] ? { employer: jobs[0].employer ?? jobs[0].name } : {}),
    });
    return true;
  }
  const title = td("report.monthTitle", { month: monthNames()[month] ?? "", year });
  const ctx = {
    jobs,
    bundesland: settings.bundesland,
    defaultRate: settings.defaultRate,
    supplements: settings.supplements,
    ...sickExportFields(settings, shifts),
    sollHours: sollHoursFor(
      jobId ? jobs.filter((j) => j.id === jobId) : jobs,
      year,
      month,
      settings.bundesland,
    ),
  };
  (kind === "xlsx" ? exportXlsx : exportPdf)(list, title, ctx);
  return true;
}
