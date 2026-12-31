import { Check } from "lucide-react";

import { SpriteIcon } from "@/components/minijob/SpriteIcon";
import { useT } from "@/lib/i18n";
import { DESIGN_STYLES } from "@/lib/minijob/theme";
import type { DesignStyle } from "@/lib/minijob/types";
import { cn } from "@/lib/utils";

function Swatches({ colors, className }: { colors: readonly string[]; className: string }) {
  return (
    <span className={cn("overflow-hidden rounded-lg border", className)} aria-hidden>
      {colors.map((color) => (
        <span key={color} className="h-8 w-4" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}

export function DesignStylePicker({
  value,
  onChange,
}: {
  value: DesignStyle;
  onChange: (style: DesignStyle) => void;
}) {
  const { t } = useT();
  return (
    <div className="grid gap-2" data-testid="design-style-picker">
      {DESIGN_STYLES.map(({ id, light, dark }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border p-3 text-left",
              active ? "border-primary bg-primary/10" : "bg-card",
            )}
          >
            <SpriteIcon name={`style-${id}`} className={active ? "text-primary" : ""} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t(`design.style.${id}`)}</span>
              <span className="block text-xs text-muted-foreground">
                {t(`design.style.${id}Desc`)}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-center gap-1">
              <Swatches colors={light} className="flex dark:hidden" />
              <Swatches colors={dark} className="hidden dark:flex" />
              <Check className={cn("size-4 text-primary", !active && "invisible")} aria-hidden />
            </span>
          </button>
        );
      })}
    </div>
  );
}
