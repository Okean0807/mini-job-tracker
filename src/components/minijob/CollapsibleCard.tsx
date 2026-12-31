import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

interface CollapsibleCardProps {
  title: string;
  /** Wichtigster Wert, auch zugeklappt sichtbar. */
  summary?: ReactNode;
  icon?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
  testId?: string;
  /** Inhalt besteht selbst aus Karten: nur die Kopfzeile bekommt eine Fläche. */
  bare?: boolean;
}

const CARD = "rounded-2xl border bg-card shadow-card";

/** Eine Fläche mit Kopfzeile, die ihren Inhalt aufklappt; innen keine weiteren Rahmen. */
export function CollapsibleCard({
  title,
  summary,
  icon,
  defaultOpen = false,
  children,
  testId,
  bare = false,
}: CollapsibleCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section
      className={bare ? undefined : CARD}
      aria-label={title}
      {...(testId ? { "data-testid": testId } : {})}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left",
          bare && CARD,
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          {summary ? (
            <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
              {summary}
            </span>
          ) : null}
        </span>
        {icon}
        <ChevronDown
          className={cn(
            "size-5 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>
      <div id={bodyId} hidden={!open} className={bare ? "pt-3" : "px-4 pb-4"}>
        {children}
      </div>
    </section>
  );
}
