import { FileUp } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { importJsonBackupWithToast } from "@/lib/minijob/json-import-toast";

export function JsonBackupImportButton() {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-1">
      <Button
        size="sm"
        variant="outline"
        className="h-auto min-h-9 w-full whitespace-normal"
        data-testid="json-quick-import-btn"
        onClick={() => input.current?.click()}
      >
        <FileUp className="size-4 shrink-0" /> {t("local.section.jsonImport")}
      </Button>
      <p className="text-xs text-muted-foreground">{t("local.section.jsonImportHint")}</p>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        data-testid="json-quick-import-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importJsonBackupWithToast(file, t);
          e.target.value = "";
        }}
      />
    </div>
  );
}
