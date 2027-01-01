import { createFileRoute } from "@tanstack/react-router";
import { Download, FileText, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { EarlierUploads } from "@/components/minijob/EarlierUploads";
import { InsightHeader } from "@/components/minijob/InsightHeader";
import { MonthDocuments } from "@/components/minijob/MonthDocuments";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { formatDate } from "@/lib/minijob/calc";
import { documentCreatedDay, formatSize } from "@/lib/minijob/documents";
import {
  deleteGeneratedDocument,
  downloadGeneratedDocument,
  listGeneratedDocuments,
  openGeneratedDocument,
  type GeneratedDocument,
} from "@/lib/minijob/generated-docs";
import { onScopeChange } from "@/lib/minijob/store";

export const Route = createFileRoute("/dokumente")({
  head: () => ({
    meta: [
      { title: "Exporte – MiniJob Tracker" },
      {
        name: "description",
        content: "Arbeitsnachweis als PDF und Einträge als Excel für jeden Monat erstellen.",
      },
      { property: "og:title", content: "Exporte – MiniJob Tracker" },
      {
        property: "og:description",
        content: "Arbeitsnachweis (PDF) und Excel (.xlsx) für jeden Monat.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ExportsPage,
});

function ExportsPage() {
  const { t } = useT();
  const [generated, setGenerated] = useState<GeneratedDocument[]>([]);

  const refresh = useCallback(() => setGenerated(listGeneratedDocuments()), []);

  useEffect(() => {
    refresh();
    // Nur Exporte des aktiven Namensraums (Konto / Lokalmodus / Gast) zeigen.
    return onScopeChange(refresh);
  }, [refresh]);

  function open(doc: GeneratedDocument) {
    if (openGeneratedDocument(doc) || downloadGeneratedDocument(doc)) return;
    toast.error(t("doc.noPayload"));
  }

  function remove(doc: GeneratedDocument) {
    deleteGeneratedDocument(doc.id);
    toast.success(t("doc.deleteOk"));
    refresh();
  }

  return (
    <main className="mx-auto max-w-lg px-4 pb-4 pt-6">
      <InsightHeader title={t("doc.pageTitle")} />
      <MonthDocuments onCreated={refresh} />

      <h2 className="mt-6 text-sm font-semibold text-muted-foreground">{t("docs.library")}</h2>
      <section className="mt-3 space-y-2" data-testid="generated-exports">
        {generated.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-8 text-center">
            <FileText className="mx-auto size-8 text-muted-foreground" aria-hidden />
            <p className="mt-3 text-sm text-muted-foreground">{t("doc.empty")}</p>
          </div>
        ) : (
          generated.map((doc) => {
            const createdDay = documentCreatedDay(doc.createdAt);
            return (
              <div key={doc.id} className="flex items-center gap-1 rounded-2xl border bg-card p-3">
                <FileText className="mr-2 size-5 shrink-0 text-primary" aria-hidden />
                <button
                  type="button"
                  className="min-h-11 min-w-0 flex-1 text-left"
                  onClick={() => open(doc)}
                >
                  <p className="truncate text-sm font-semibold">{doc.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatSize(doc.size)}
                    {createdDay ? ` · ${formatDate(createdDay)}` : ""}
                    {doc.payloadStatus === "downloaded_only" ? ` · ${t("doc.downloadedOnly")}` : ""}
                  </p>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={t("doc.redownload")}
                  onClick={() => {
                    if (!downloadGeneratedDocument(doc)) toast.error(t("doc.noPayload"));
                  }}
                >
                  <Download className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={t("doc.delete")}
                  onClick={() => remove(doc)}
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            );
          })
        )}
      </section>

      <EarlierUploads />
    </main>
  );
}
