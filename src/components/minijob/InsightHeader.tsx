import { Link } from "@tanstack/react-router";

import { useAiAvailability } from "@/hooks/use-ai-availability";
import { isNavItemAvailable } from "@/lib/ai/availability";
import { useT } from "@/lib/i18n";
import type { UiMode } from "@/lib/minijob/types";
import { visible, type Feature } from "@/lib/minijob/uimode";

const ITEMS: { to: string; labelKey: string; feature: Feature }[] = [
  { to: "/statistik", labelKey: "nav.stats", feature: "nav.stats" },
  { to: "/dokumente", labelKey: "nav.docs", feature: "nav.docs" },
  { to: "/assistent", labelKey: "nav.ai", feature: "nav.ai" },
];

interface InsightHeaderProps {
  uiMode: UiMode;
  /** Name der Unterseite; der Umschalter zeigt ihn, Screenreader bekommen ihn als Überschrift. */
  title: string;
}

/** Gemeinsamer Kopf von „Einblick“: ein Bereich, darunter Statistik und Dokumente als Segmente. */
export function InsightHeader({ uiMode, title }: InsightHeaderProps) {
  const { t } = useT();
  const aiAvailability = useAiAvailability();
  const items = ITEMS.filter(
    (n) => visible(n.feature, uiMode) && isNavItemAvailable(n.to, aiAvailability),
  );
  return (
    <header>
      <h1 className="text-2xl font-extrabold tracking-tight">
        {t("nav.insight")}
        <span className="sr-only">: {title}</span>
      </h1>
      {items.length > 1 ? (
        <nav
          className="mt-3 flex gap-1 rounded-2xl bg-muted p-1"
          aria-label={t("nav.insight")}
          data-testid="insight-switch"
        >
          {items.map(({ to, labelKey }) => (
            <Link
              key={to}
              to={to}
              activeProps={{
                className: "bg-card text-card-foreground shadow-sm",
                "aria-current": "page",
              }}
              inactiveProps={{ className: "text-foreground/80" }}
              className="insight-link flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-xl px-2 text-sm font-semibold"
            >
              {t(labelKey)}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
