import { Link, useRouterState } from "@tanstack/react-router";
import { BarChart3, Briefcase, CalendarDays, Menu, Plus } from "lucide-react";
import { lazy, Suspense, useState } from "react";

import { useT } from "@/lib/i18n";
import type { UiMode } from "@/lib/minijob/types";
import { visible, type Feature } from "@/lib/minijob/uimode";

const NewEntryDialogs = lazy(() => import("@/components/minijob/NewEntryDialogs"));

interface DockItem {
  to: string;
  labelKey: string;
  icon: typeof CalendarDays;
  feature?: Feature;
  /** Unterseite dieses Bereichs: hebt den Punkt hervor, ohne „aktuelle Seite“ zu melden. */
  section?: string;
}

const LEFT: DockItem[] = [
  { to: "/", labelKey: "nav.today", icon: CalendarDays },
  {
    to: "/statistik",
    labelKey: "nav.insight",
    icon: BarChart3,
    feature: "nav.stats",
    section: "/dokumente",
  },
];
const RIGHT: DockItem[] = [
  { to: "/jobs", labelKey: "nav.jobs", icon: Briefcase, feature: "nav.jobs" },
  { to: "/einstellungen", labelKey: "nav.more", icon: Menu },
];

function DockLinks({ items, uiMode }: { items: DockItem[]; uiMode: UiMode }) {
  const { t } = useT();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <ul className="flex min-w-0 flex-1">
      {items
        .filter((item) => !item.feature || visible(item.feature, uiMode))
        .map(({ to, labelKey, icon: Icon, section }) => {
          const label = t(labelKey);
          return (
            <li key={to} className="min-w-0 flex-1">
              <Link
                to={to}
                title={label}
                aria-label={label}
                activeOptions={{ exact: to === "/" }}
                activeProps={{ className: "text-primary", "aria-current": "page" }}
                inactiveProps={{
                  className: section === pathname ? "text-primary" : "text-muted-foreground",
                }}
                className="flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-medium leading-tight"
              >
                <Icon className="size-5 shrink-0" aria-hidden />
                <span className="nav-label w-full overflow-hidden text-center text-ellipsis whitespace-nowrap break-normal">
                  {label}
                </span>
              </Link>
            </li>
          );
        })}
    </ul>
  );
}

/** Schwebendes Dock: vier Bereiche und in der Mitte „+“ für einen neuen Eintrag. */
export function BottomDock({ uiMode }: { uiMode: UiMode }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  return (
    <>
      <nav className="dock-wrap" aria-label={t("dock.label")}>
        <div className="dock glass">
          <DockLinks items={LEFT} uiMode={uiMode} />
          <button
            type="button"
            className="dock-plus"
            aria-label={t("dock.newEntry")}
            data-testid="dock-new-entry"
            onClick={() => {
              setUsed(true);
              setOpen(true);
            }}
          >
            <Plus className="size-7" aria-hidden />
          </button>
          <DockLinks items={RIGHT} uiMode={uiMode} />
        </div>
      </nav>
      {used ? (
        <Suspense fallback={null}>
          <NewEntryDialogs open={open} onOpenChange={setOpen} />
        </Suspense>
      ) : null}
    </>
  );
}
