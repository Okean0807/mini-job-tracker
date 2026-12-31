import { Button } from "@/components/ui/button";
import type { TFunction } from "@/lib/i18n";
import type { TimeTemplate } from "@/lib/minijob/time-templates";

interface TimeTemplateChipsProps {
  templates: TimeTemplate[];
  start: string;
  end: string;
  breakMinutes: number;
  onSelect: (template: TimeTemplate) => void;
  t: TFunction;
}

/** Zuletzt genutzte Arbeitszeiten dieses Jobs: Beginn, Ende und Pause mit einem Tipp. */
export function TimeTemplateChips({
  templates,
  start,
  end,
  breakMinutes,
  onSelect,
  t,
}: TimeTemplateChipsProps) {
  if (templates.length === 0) return null;
  return (
    <div role="group" aria-label={t("sheet.times")} data-testid="time-templates" className="mb-2">
      <p className="mb-1.5 text-xs text-muted-foreground">{t("sheet.times")}</p>
      <div className="flex flex-wrap gap-1.5">
        {templates.map((item) => {
          const selected =
            item.start === start && item.end === end && item.breakMinutes === breakMinutes;
          return (
            <Button
              key={`${item.start}-${item.end}-${item.breakMinutes}`}
              type="button"
              variant={selected ? "default" : "outline"}
              size="sm"
              aria-pressed={selected}
              className="h-11 px-3 text-sm tabular-nums"
              onClick={() => onSelect(item)}
            >
              {item.start}–{item.end}
              {item.breakMinutes > 0 ? ` · ${item.breakMinutes} ${t("entry.minutesShort")}` : ""}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
