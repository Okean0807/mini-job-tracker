/**
 * BL-4 (T-19), zu D-4: Solange dieser Tab unter dem Grabstein steht (Datenschlüssel des Benutzer-Scopes von außen gelöscht,
 * z. B. Abmeldung oder Kontolöschung in einem anderen Tab), werden Änderungen hier nicht gespeichert. Der Hinweis ist dauerhaft
 * (nicht schließbar) und verschwindet erst nach Scope-Wechsel oder Neuladen.
 */
import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { isScopeTombstoned, useAppData } from "@/lib/minijob/store";

export function ScopeTombstoneBanner() {
  const { t } = useT();
  useAppData(); // Zustandswechsel des Grabsteins gehen über emit() an die Store-Abonnenten → neu rendern
  if (!isScopeTombstoned()) return null;
  return (
    <div
      role="alert"
      data-testid="scope-tombstone-banner"
      className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/50 bg-amber-100 px-4 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100"
    >
      <span className="flex items-center gap-2">
        <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
        {t("tombstone.notice")}
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-testid="scope-tombstone-reload"
        onClick={() => window.location.reload()}
      >
        {t("tombstone.reload")}
      </Button>
    </div>
  );
}
