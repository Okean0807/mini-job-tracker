import { RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { RetroImpactDialog } from "@/components/minijob/RetroImpactDialog";
import { useT } from "@/lib/i18n";
import { formatEuro, formatHours, isoDate } from "@/lib/minijob/calc";
import { repeatPlan, repeatRetroImpact, type RepeatPlan } from "@/lib/minijob/repeat-shift";
import type { RetroImpact } from "@/lib/minijob/retro-impact";
import { addShift, getShift, removeShift } from "@/lib/minijob/service";
import { getData, useAppData } from "@/lib/minijob/store";

const UNDO_MS = 8000;

/** Letzte Schicht mit einem Tipp für heute erfassen; der Hinweis bietet „Rückgängig“. */
export function RepeatShiftTile() {
  const { t } = useT();
  const data = useAppData();
  const today = isoDate(new Date());
  const plan = useMemo(() => repeatPlan(data, today), [data, today]);
  const [retro, setRetro] = useState<{ impact: RetroImpact; plan: RepeatPlan } | null>(null);
  if (!plan) return null;

  function save(next: RepeatPlan) {
    const { id } = addShift(next.shift);
    toast.success(t("repeat.saved"), {
      duration: UNDO_MS,
      action: {
        label: t("repeat.undo"),
        onClick: () => {
          if (!getShift(id)) return;
          removeShift(id);
          toast.message(t("repeat.undone"));
        },
      },
    });
  }

  function repeat() {
    const current = getData();
    const fresh = repeatPlan(current, isoDate(new Date()));
    if (!fresh || fresh.blocked) return;
    const impact = repeatRetroImpact(fresh, current);
    if (impact) setRetro({ impact, plan: fresh });
    else save(fresh);
  }

  const times = `${plan.shift.start}–${plan.shift.end}`;
  const amounts = `${formatHours(plan.hours)} · ${formatEuro(plan.earnings)}`;
  const summary = [plan.job?.name, times, amounts].filter(Boolean).join(", ");

  return (
    <>
      <button
        type="button"
        data-testid="repeat-shift"
        disabled={plan.blocked}
        aria-label={
          plan.blocked
            ? `${t("repeat.title")}: ${t("repeat.blocked")}`
            : t("repeat.label", { summary })
        }
        onClick={repeat}
        className="flex h-full min-w-0 flex-col only:col-span-full rounded-2xl border bg-card p-3.5 text-left shadow-card"
      >
        <span className="flex w-full items-center justify-between gap-2 text-sm font-semibold">
          {t("repeat.title")}
          <RotateCcw className="size-4 shrink-0 text-primary" aria-hidden />
        </span>
        <span className="mt-1.5 flex w-full min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {plan.job ? (
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: plan.job.color }}
              aria-hidden
            />
          ) : null}
          <span className="truncate">{plan.job?.name ?? times}</span>
        </span>
        <span className="mt-auto pt-1 text-xs font-semibold tabular-nums">
          {plan.blocked ? t("repeat.blocked") : amounts}
        </span>
      </button>
      <RetroImpactDialog
        impact={retro?.impact ?? null}
        onCancel={() => setRetro(null)}
        onConfirm={() => {
          const pending = retro;
          setRetro(null);
          if (pending) save(pending.plan);
        }}
      />
    </>
  );
}
