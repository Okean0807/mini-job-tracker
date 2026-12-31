import { ClipboardList, Plus } from "lucide-react";
import { useState } from "react";

import { WorkCodeDialog } from "@/components/minijob/WorkCodeDialog";
import { CollapsibleCard } from "@/components/minijob/CollapsibleCard";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import type { WorkCodeDef } from "@/lib/minijob/types";

export function WorkCodesCard({ workCodes }: { workCodes: WorkCodeDef[] }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WorkCodeDef | null>(null);

  function openNew() {
    setEditing(null);
    setOpen(true);
  }

  function openEdit(item: WorkCodeDef) {
    setEditing(item);
    setOpen(true);
  }

  return (
    <CollapsibleCard
      title={t("worklog.myWorkCodes")}
      summary={workCodes.length > 0 ? String(workCodes.length) : null}
      icon={<ClipboardList className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
    >
      {workCodes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("worklog.myWorkCodesEmpty")}</p>
      ) : (
        <ul className="divide-y">
          {workCodes.map((item) => (
            <li key={item.code}>
              <button
                type="button"
                onClick={() => openEdit(item)}
                className="min-h-11 w-full px-1 py-2.5 text-left hover:bg-muted/50"
              >
                <p className="truncate text-sm font-medium">
                  {item.code} · {item.label}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Button type="button" variant="outline" size="sm" className="mt-3 w-full" onClick={openNew}>
        <Plus className="size-4" /> {t("worklog.newWorkCode")}
      </Button>

      <WorkCodeDialog open={open} onOpenChange={setOpen} item={editing} />
    </CollapsibleCard>
  );
}
