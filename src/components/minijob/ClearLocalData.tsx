import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/minijob/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { clearAllLocalData } from "@/lib/minijob/clear-local-data";

/** Mehr → Lokale Daten: alles auf diesem Gerät löschen, nur nach ausdrücklicher Bestätigung. */
export function ClearLocalData() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <section
      className="space-y-3 rounded-2xl border bg-card p-4 shadow-card"
      data-testid="local-data-section"
    >
      <h2 className="text-sm font-semibold">{t("local.clear.section")}</h2>
      <p className="text-xs text-muted-foreground">{t("local.clear.desc")}</p>
      <Button
        variant="outline"
        className="h-auto min-h-11 w-full whitespace-normal text-destructive"
        data-testid="clear-local-data-btn"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="size-4" aria-hidden /> {t("local.clear.button")}
      </Button>
      <ConfirmDialog
        open={open}
        title={t("local.clear.title")}
        confirmLabel={t("local.clear.confirm")}
        destructive
        testId="clear-local-data-dialog"
        onClose={() => setOpen(false)}
        onConfirm={() => {
          clearAllLocalData();
          toast.success(t("local.clear.done"));
        }}
      >
        <p>{t("local.clear.body")}</p>
        <p>{t("local.clear.cloud")}</p>
      </ConfirmDialog>
    </section>
  );
}
