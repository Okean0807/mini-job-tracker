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

/** Umschalter im Bereich „Einblick“: Seiten, die im Dock keinen eigenen Platz haben. */
export function InsightSwitch({ uiMode }: { uiMode: UiMode }) {
  const { t } = useT();
  const aiAvailability = useAiAvailability();
  const items = ITEMS.filter(
    (n) => visible(n.feature, uiMode) && isNavItemAvailable(n.to, aiAvailability),
  );
  if (items.length < 2) return null;
  return (
    <nav className="mb-4 flex gap-2" aria-label={t("nav.insight")} data-testid="insight-switch">
      {items.map(({ to, labelKey }) => (
        <Link
          key={to}
          to={to}
          activeProps={{
            className: "border-primary bg-primary/10 text-foreground",
            "aria-current": "page",
          }}
          inactiveProps={{ className: "bg-card text-muted-foreground" }}
          className="insight-link flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-full border px-3 text-sm font-medium"
        >
          {t(labelKey)}
        </Link>
      ))}
    </nav>
  );
}
