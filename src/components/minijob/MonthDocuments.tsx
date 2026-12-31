import { ChevronLeft, ChevronRight, ClipboardList, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { monthNames } from "@/lib/minijob/calc";
import { createMonthDocument, type MonthDocumentKind } from "@/lib/minijob/month-documents";
import { useAppData } from "@/lib/minijob/store";

const DOCUMENTS = [
  { kind: "worklog", labelKey: "stats.export.worklog", icon: ClipboardList },
  { kind: "proof", labelKey: "stats.export.proof", icon: ClipboardList },
  { kind: "xlsx", labelKey: "docs.excel", icon: FileSpreadsheet },
] as const;

/** Leistungsnachweis, Arbeitsnachweis und Excel für einen Monat direkt aus „Dokumente“. */
export function MonthDocuments({ onCreated }: { onCreated: () => void }) {
  const { t } = useT();
  const data = useAppData();
  const [period, setPeriod] = useState(() => new Date(new Date().setDate(1)));
  const [jobId, setJobId] = useState("");
  const year = period.getFullYear();
  const month = period.getMonth();

  const move = (delta: number) => setPeriod(new Date(year, month + delta, 1));
  function create(kind: MonthDocumentKind) {
    if (!createMonthDocument(kind, data, { year, month, jobId: jobId || undefined })) {
      toast.error(t("stats.toast.noData"));
      return;
    }
    toast.success(t("stats.toast.exportSuccess"));
    onCreated();
  }

  return (
    <section
      aria-label={t("docs.create")}
      data-testid="month-documents"
      className="mt-4 rounded-3xl border bg-card p-4 shadow-card"
    >
      <h2 className="text-sm font-semibold">{t("docs.create")}</h2>
      <div className="mt-1 flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t("cal.prevMonth")}
          onClick={() => move(-1)}
        >
          <ChevronLeft className="size-5" />
        </Button>
        <p className="font-semibold" aria-live="polite">
          {monthNames()[month]} {year}
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t("cal.nextMonth")}
          onClick={() => move(1)}
        >
          <ChevronRight className="size-5" />
        </Button>
      </div>
      {data.jobs.length > 1 ? (
        <select
          value={jobId}
          aria-label={t("label.job")}
          onChange={(e) => setJobId(e.target.value)}
          className="mt-1 h-11 w-full rounded-xl border bg-background px-3 text-sm"
        >
          <option value="">{t("stats.allJobs")}</option>
          {data.jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.name}
            </option>
          ))}
        </select>
      ) : null}
      <div className="mt-3 grid gap-2">
        {DOCUMENTS.map(({ kind, labelKey, icon: Icon }) => (
          <Button
            key={kind}
            variant={kind === "xlsx" ? "outline" : "default"}
            className="h-auto min-h-12 w-full justify-start whitespace-normal px-4 text-left text-sm font-semibold"
            data-testid={`create-${kind}`}
            onClick={() => create(kind)}
          >
            <Icon className="size-5" aria-hidden /> {t(labelKey)}
          </Button>
        ))}
      </div>
    </section>
  );
}
