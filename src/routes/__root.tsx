import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { BarChart3, Bot, Briefcase, CalendarDays, FileText, Settings } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { PinLock } from "@/components/minijob/PinLock";
import { isLegalPath } from "@/lib/minijob/legal-links";
import { OnboardingWizard } from "@/components/minijob/OnboardingWizard";
import { PostAuthLanding } from "@/components/minijob/PostAuthLanding";
import { useWizardDone } from "@/components/minijob/use-wizard-done";
import { ProfileRestoreSplash } from "@/components/minijob/ProfileRestoreSplash";
import { useAuthSession } from "@/hooks/use-auth-session";
import { isOAuthLandingPending } from "@/lib/minijob/post-auth-landing";
import { LocalDataImportPrompt } from "@/components/minijob/LocalDataImport";
import { ScopeBoundary, useActiveScopeKey } from "@/components/minijob/ScopeBoundary";
import {
  isFirstProfileRestorePending,
  resolveWizardOverlay,
  shouldShowOnboardingWizard,
} from "@/lib/minijob/wizard-flow";
import { initCloudSync, useSyncState } from "../lib/minijob/cloud";
import { isCloudEnabled } from "../lib/minijob/feature-flags";
import { initNotifications } from "../lib/minijob/notify";
import { requestPersistentStorage } from "../lib/minijob/persist-storage";
import {
  getData,
  isPersistFailed,
  loadFromStorage,
  onPersistError,
  useAppData,
} from "../lib/minijob/store";
import { useT } from "@/lib/i18n";
import { applyAppearance } from "../lib/minijob/theme";
import { visible, type Feature } from "../lib/minijob/uimode";
import { useAiAvailability } from "@/hooks/use-ai-availability";
import { isNavItemAvailable } from "@/lib/ai/availability";
import type { UiMode } from "../lib/minijob/types";
import { registerServiceWorker } from "../lib/pwa";

function NotFoundComponent() {
  const { t } = useT();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t("error.notFoundTitle")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("error.notFoundHint")}</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("error.toHome")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const { t } = useT();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {t("error.pageLoad")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("error.pageLoadHint")}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("action.retry")}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t("error.toHome")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#0f766e" },
      { name: "author", content: "MiniJob Tracker" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "MiniJob Tracker – Arbeitszeiten & Verdienst erfassen" },
      { property: "og:title", content: "MiniJob Tracker – Arbeitszeiten & Verdienst erfassen" },
      { name: "twitter:title", content: "MiniJob Tracker – Arbeitszeiten & Verdienst erfassen" },
      {
        name: "description",
        content:
          "Arbeitszeiten per Timer oder Kalender erfassen, Zuschläge und Verdienst automatisch berechnen – mit Jobs, Statistiken und Export.",
      },
      {
        property: "og:description",
        content:
          "Arbeitszeiten per Timer oder Kalender erfassen, Zuschläge und Verdienst automatisch berechnen – mit Jobs, Statistiken und Export.",
      },
      {
        name: "twitter:description",
        content:
          "Arbeitszeiten per Timer oder Kalender erfassen, Zuschläge und Verdienst automatisch berechnen – mit Jobs, Statistiken und Export.",
      },
      {
        property: "og:image",
        content:
          "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/060d78ae-9232-45ed-bd88-7de649204a2e",
      },
      {
        name: "twitter:image",
        content:
          "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/060d78ae-9232-45ed-bd88-7de649204a2e",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/icon-192.png" },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="de">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

const NAV: {
  to: string;
  labelKey: string;
  icon: typeof CalendarDays;
  feature?: Feature;
}[] = [
  { to: "/", labelKey: "nav.overview", icon: CalendarDays },
  { to: "/statistik", labelKey: "nav.stats", icon: BarChart3, feature: "nav.stats" },
  { to: "/jobs", labelKey: "nav.jobs", icon: Briefcase, feature: "nav.jobs" },
  { to: "/dokumente", labelKey: "nav.docs", icon: FileText, feature: "nav.docs" },
  { to: "/assistent", labelKey: "nav.ai", icon: Bot, feature: "nav.ai" },
  { to: "/einstellungen", labelKey: "nav.settings", icon: Settings },
];

function BottomNav({ uiMode }: { uiMode: UiMode }) {
  const { t } = useT();
  const aiAvailability = useAiAvailability();
  const items = NAV.filter(
    (n) => (!n.feature || visible(n.feature, uiMode)) && isNavItemAvailable(n.to, aiAvailability),
  );
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur">
      <ul className="mx-auto flex max-w-lg">
        {items.map(({ to, labelKey, icon: Icon }) => {
          const label = t(labelKey);
          return (
            <li key={to} className="min-w-0 flex-1">
              <Link
                to={to}
                title={label}
                aria-label={label}
                activeOptions={{ exact: to === "/" }}
                activeProps={{ className: "text-primary" }}
                inactiveProps={{ className: "text-muted-foreground" }}
                className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] font-medium leading-tight"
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
    </nav>
  );
}

/**
 * Konflikte/Fehler beim Cloud-Abgleich sichtbar machen: sonst stoppt das
 * automatische Backup still und der Hinweis wäre nur in den Einstellungen zu
 * sehen.
 */
function SyncAlerts() {
  const { t } = useT();
  const { status, message } = useSyncState();
  const previous = useRef(status);

  useEffect(() => {
    if (previous.current === status) return;
    previous.current = status;
    if (status === "conflict") {
      toast.warning(t("set.account.cloud.sync.conflict"), { id: "sync-conflict" });
    } else if (status === "error") {
      toast.error(message ?? t("set.account.cloud.sync.error"), { id: "sync-error" });
    }
  }, [status, message, t]);

  return null;
}

/**
 * Lokales Speichern kann fehlschlagen (voller Speicher, Privatmodus). Ohne
 * Hinweis hielte der Nutzer die Eingabe für gesichert.
 */
function StorageAlert() {
  const { t } = useT();

  useEffect(() => {
    const show = (failed: boolean) => {
      if (failed) toast.error(t("error.storage"), { id: "storage-error", duration: 10000 });
    };
    show(isPersistFailed());
    const unsubscribe = onPersistError(show);
    return () => {
      unsubscribe();
    };
  }, [t]);

  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  const { settings, jobs } = useAppData();
  const [ready, setReady] = useState(false);
  // PIN unlock gilt nur für den Namensraum, in dem entsperrt wurde: nach
  // Konto-/Scope-Wechsel greift die PIN des neuen Bestands sofort.
  const scope = useActiveScopeKey();
  const [unlockedScope, setUnlockedScope] = useState<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    // Bestand ohne PIN beim Betreten des Namensraums → entsperrt (wie bisher beim Start);
    // eine später aktivierte PIN sperrt erst beim nächsten Start/Scope-Wechsel.
    const current = getData().settings;
    if (!(current.pinEnabled && current.pin)) setUnlockedScope(scope);
  }, [scope, ready]);
  const [showWizard, setShowWizard] = useState(false);
  // A Google sign-in started in this tab and is not settled yet (see post-auth-landing.ts).
  const [oauthReturn, setOauthReturn] = useState(false);

  useEffect(() => {
    try {
      loadFromStorage();
      setOauthReturn(isOAuthLandingPending());
      const data = getData();
      const loaded = data.settings;
      applyAppearance(loaded);
      // D-29 (v1.0): ohne Cloud kein Abgleich, kein Supabase-Zugriff beim Start.
      if (isCloudEnabled()) initCloudSync();
      initNotifications();
      void requestPersistentStorage();
      registerServiceWorker();
      setShowWizard(shouldShowOnboardingWizard(loaded, data.jobs));
    } catch (error) {
      console.error("[root] bootstrap failed", error);
    } finally {
      // Always unblock the Outlet — a cloud/supabase failure must not blank the app.
      setReady(true);
    }
  }, []);

  // Cloud restore of a completed profile (isWizardComplete) after Google —
  // close the wizard so returning users reach Dashboard. Incomplete / Skip-era /
  // empty backups stay incomplete so new users stay in the wizard (Work Mode…).
  useEffect(() => {
    setShowWizard(shouldShowOnboardingWizard(settings, jobs));
  }, [settings.onboarded, settings.wizardCompletedAt, jobs]);

  useEffect(() => {
    applyAppearance(settings);
  }, [
    settings.themeMode,
    settings.accent,
    settings.textSize,
    settings.touchSize,
    settings.highContrast,
    settings.reduceMotion,
    settings.uiMode,
  ]);

  const onLegalPage = isLegalPath(useRouterState({ select: (state) => state.location.pathname }));

  // Existing account on a device without its data: the cloud may hold a complete profile, so
  // the wizard waits for the first comparison instead of flashing for an "empty" profile.
  const { status: authStatus } = useAuthSession();
  const sync = useSyncState();
  const scopeIsUser = scope.startsWith("u:");
  const restorePending =
    isFirstProfileRestorePending({
      signedIn: sync.signedIn,
      scopeIsUser,
      lastSyncedAt: sync.lastSyncedAt,
      status: sync.status,
    }) ||
    // Returning from Google: session or account namespace not ready yet.
    (oauthReturn && (authStatus === "loading" || (authStatus === "signed_in" && !scopeIsUser)));
  const wizardOverlay = resolveWizardOverlay({ wizardNeeded: showWizard, restorePending });
  const hideWizard = useCallback(() => setShowWizard(false), []);
  const finishWizard = useWizardDone(hideWizard);
  const settleOauthReturn = useCallback(() => setOauthReturn(false), []);

  const locked = ready && settings.pinEnabled && Boolean(settings.pin) && unlockedScope !== scope;

  return (
    <QueryClientProvider client={queryClient}>
      <div className="app-shell min-h-screen pb-28">
        {ready ? (
          // key: Seiten samt offener Dialoge (Schicht, Job, Auftrag …) bei
          // Konto-/Scope-Wechsel verwerfen – nie in den neuen Namensraum speichern.
          <ScopeBoundary>
            <Outlet />
          </ScopeBoundary>
        ) : null}
      </div>

      {/* Hide nav under wizard/PIN overlays (z-40 under z-60) and while bootstrapping */}
      {ready && !showWizard && !locked ? <BottomNav uiMode={settings.uiMode} /> : null}
      {locked ? <PinLock settings={settings} onUnlock={() => setUnlockedScope(scope)} /> : null}
      {ready && !locked && wizardOverlay === "restoring" ? (
        <div hidden={onLegalPage}>
          <ProfileRestoreSplash />
        </div>
      ) : null}
      {ready && !locked && wizardOverlay === "wizard" ? (
        // Auf den öffentlichen Rechtsseiten bleibt der Assistent gemountet (Schritt und
        // Eingaben bleiben erhalten), liegt aber nicht über der Seite.
        <div hidden={onLegalPage} data-testid="wizard-host">
          {/* key: Wizard-Eingaben (In-Memory) nie in einen anderen Namensraum mitnehmen. */}
          <OnboardingWizard key={scope} settings={settings} onDone={finishWizard} />
        </div>
      ) : null}
      {ready ? (
        <PostAuthLanding
          authStatus={authStatus}
          restorePending={restorePending}
          onSettled={settleOauthReturn}
        />
      ) : null}
      {ready && !locked ? <LocalDataImportPrompt /> : null}
      <SyncAlerts />
      <StorageAlert />
      <Toaster position="top-center" />
    </QueryClientProvider>
  );
}
