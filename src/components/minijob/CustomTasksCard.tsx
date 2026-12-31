import { ClipboardList, Plus } from "lucide-react";
import { useState } from "react";

import { CustomTaskDialog } from "@/components/minijob/CustomTaskDialog";
import { CollapsibleCard } from "@/components/minijob/CollapsibleCard";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export function CustomTasksCard({ tasks }: { tasks: string[] }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  function openNew() {
    setEditing(null);
    setOpen(true);
  }

  function openEdit(item: string) {
    setEditing(item);
    setOpen(true);
  }

  return (
    <CollapsibleCard
      title={t("worklog.myTasks")}
      summary={tasks.length > 0 ? String(tasks.length) : null}
      icon={<ClipboardList className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
    >
      {tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("worklog.myTasksEmpty")}</p>
      ) : (
        <ul className="divide-y">
          {tasks.map((item) => (
            <li key={item}>
              <button
                type="button"
                onClick={() => openEdit(item)}
                className="min-h-11 w-full px-1 py-2.5 text-left hover:bg-muted/50"
              >
                <p className="truncate text-sm font-medium">{item}</p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Button type="button" variant="outline" size="sm" className="mt-3 w-full" onClick={openNew}>
        <Plus className="size-4" /> {t("worklog.newTask")}
      </Button>

      <CustomTaskDialog open={open} onOpenChange={setOpen} item={editing} />
    </CollapsibleCard>
  );
}
