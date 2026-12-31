import { Building2, Plus } from "lucide-react";
import { useState } from "react";

import { ObjectDialog } from "@/components/minijob/ObjectDialog";
import { CollapsibleCard } from "@/components/minijob/CollapsibleCard";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { objectAddressPreview } from "@/lib/minijob/work-objects";
import type { WorkObject } from "@/lib/minijob/types";

export function ObjectsCard({ objects }: { objects: WorkObject[] }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WorkObject | null>(null);

  function openNew() {
    setEditing(null);
    setOpen(true);
  }

  function openEdit(obj: WorkObject) {
    setEditing(obj);
    setOpen(true);
  }

  return (
    <CollapsibleCard
      title={t("object.title")}
      summary={objects.length > 0 ? String(objects.length) : null}
      icon={<Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
    >
      {objects.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("object.empty")}</p>
      ) : (
        <ul className="divide-y">
          {objects.map((obj) => {
            const preview = objectAddressPreview(obj);
            return (
              <li key={obj.id}>
                <button
                  type="button"
                  onClick={() => openEdit(obj)}
                  className="min-h-11 w-full px-1 py-2.5 text-left hover:bg-muted/50"
                >
                  <p className="truncate text-sm font-medium">{obj.name}</p>
                  {preview ? (
                    <p className="truncate text-xs text-muted-foreground">{preview}</p>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Button type="button" variant="outline" size="sm" className="mt-3 w-full" onClick={openNew}>
        <Plus className="size-4" /> {t("object.new")}
      </Button>

      <ObjectDialog open={open} onOpenChange={setOpen} object={editing} />
    </CollapsibleCard>
  );
}
