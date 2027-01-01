import { FileText, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAuthSession } from "@/hooks/use-auth-session";
import { useT } from "@/lib/i18n";
import {
  deleteDocument,
  documentUrl,
  formatSize,
  listDocuments,
  type DocumentRow,
} from "@/lib/minijob/documents";

/**
 * Seit v2.1.0 gibt es keinen Datei-Upload mehr. Wer früher etwas hochgeladen hat, muss diese
 * Dateien weiter öffnen und löschen können (Art. 15, 17 DSGVO); ohne Altbestand erscheint nichts.
 */
export function EarlierUploads() {
  const { t } = useT();
  const { status, session } = useAuthSession();
  const userId = status === "signed_in" ? session?.user.id : undefined;
  const [docs, setDocs] = useState<DocumentRow[]>([]);

  useEffect(() => {
    let active = true;
    setDocs([]);
    if (!userId) return;
    listDocuments()
      .then((rows) => {
        if (active) setDocs(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId]);

  if (docs.length === 0) return null;

  async function open(doc: DocumentRow) {
    try {
      window.open(await documentUrl(doc.path), "_blank", "noopener");
    } catch {
      toast.error(t("doc.error"));
    }
  }

  async function remove(doc: DocumentRow) {
    try {
      await deleteDocument(doc);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      toast.success(t("doc.deleteOk"));
    } catch {
      toast.error(t("doc.error"));
    }
  }

  return (
    <section className="mt-6 space-y-2" data-testid="earlier-uploads">
      <h2 className="text-sm font-semibold text-muted-foreground">{t("exports.earlierUploads")}</h2>
      <p className="text-xs text-muted-foreground">{t("exports.earlierUploadsHint")}</p>
      {docs.map((doc) => (
        <div key={doc.id} className="flex items-center gap-1 rounded-2xl border bg-card p-3">
          <FileText className="mr-2 size-5 shrink-0 text-primary" aria-hidden />
          <button
            type="button"
            className="min-h-11 min-w-0 flex-1 text-left"
            onClick={() => void open(doc)}
          >
            <p className="truncate text-sm font-semibold">{doc.name}</p>
            <p className="text-xs text-muted-foreground">{formatSize(doc.size)}</p>
          </button>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label={t("doc.delete")}
            onClick={() => void remove(doc)}
          >
            <Trash2 className="size-4 text-destructive" />
          </Button>
        </div>
      ))}
    </section>
  );
}
