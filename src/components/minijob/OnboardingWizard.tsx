import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { LegalLinks } from "@/components/minijob/LegalLinks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthSession } from "@/hooks/use-auth-session";
import { useT } from "@/lib/i18n";
import { LANGUAGES } from "@/lib/i18n/core";
import { formatHours, weekdayNames } from "@/lib/minijob/calc";
import {
  enterTestModeScope,
  markWizardPendingFirstSync,
  performSignOut,
} from "@/lib/minijob/cloud";
import { isCloudEnabled } from "@/lib/minijob/feature-flags";
import { signInWithOAuthProvider } from "@/lib/minijob/oauth-sign-in";
import {
  clearOnboardingDraft,
  draftRate,
  emptyJobDraft,
  isJobDraftReady,
  jobFromDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
  type OnboardingJobDraft,
} from "@/lib/minijob/onboarding-draft";
import { weeklyPlanHours } from "@/lib/minijob/schedule";
import { markOAuthPending } from "@/lib/minijob/storage-scope";
import {
  getActiveScope,
  getData,
  newId,
  nextJobColor,
  saveJob,
  updateSettings,
} from "@/lib/minijob/store";
import { SELECTABLE_WORK_MODES, type Settings } from "@/lib/minijob/types";
import {
  WIZARD_STEPS,
  WIZARD_STEP_INDEX,
  canFinishWizard,
  isWizardComplete,
  resolveWizardResumeStep,
} from "@/lib/minijob/wizard-flow";
import { cn } from "@/lib/utils";

interface Props {
  settings: Settings;
  onDone: () => void;
}

export function OnboardingWizard({ settings, onDone }: Props) {
  const { t, locale } = useT();
  const { status: authStatus, session } = useAuthSession();
  const [draft] = useState(loadOnboardingDraft);
  const [job, setJob] = useState<OnboardingJobDraft>(
    () => draft?.job ?? emptyJobDraft(settings.defaultRate),
  );
  const [step, setStep] = useState(() =>
    resolveWizardResumeStep(draft?.step, isJobDraftReady(job)),
  );

  // D-29: ohne Cloud ist „auf diesem Gerät“ der einzige Weg – kein Google-Knopf.
  const cloudEnabled = isCloudEnabled();
  const localMode = !cloudEnabled || settings.localDemoMode === true;
  const canFinish = canFinishWizard(authStatus, localMode);
  const rateMissing = draftRate(job) === 0;
  const jobReady = isJobDraftReady(job);
  const weekdays = weekdayNames(locale, "short");

  function patchJob(patch: Partial<OnboardingJobDraft>) {
    setJob((current) => ({ ...current, ...patch }));
  }

  function goTo(next: number) {
    saveOnboardingDraft({ step: next, job });
    setStep(next);
  }

  /** Schreibt Job und Standardlohn in den gerade aktiven Namensraum. */
  function complete() {
    const existing = getData();
    const name = job.name.trim();
    if (!isWizardComplete(existing.settings, existing.jobs)) {
      updateSettings({ defaultRate: draftRate(job) });
    }
    if (!existing.jobs.some((j) => j.name === name)) {
      saveJob(jobFromDraft(job, newId(), nextJobColor()));
    }
    updateSettings({ onboarded: true, wizardCompletedAt: Date.now() });
    clearOnboardingDraft();
    toast.success(t("wiz.toast.done"));
    onDone();
  }

  function finish() {
    if (!jobReady) {
      goTo(WIZARD_STEP_INDEX.job);
      return;
    }
    // Avoid false FIRST_SYNC jobs conflict if sync races finish before lastSyncedAt.
    if (cloudEnabled && authStatus === "signed_in") markWizardPendingFirstSync();
    complete();
  }

  /** Lokalmodus: eigener Namensraum `demo`, keine Anmeldung, keine Scheinsitzung. */
  function finishLocally() {
    if (!jobReady) {
      goTo(WIZARD_STEP_INDEX.job);
      return;
    }
    const language = settings.language;
    clearOnboardingDraft();
    if (!enterTestModeScope()) return;
    updateSettings({ localDemoMode: true, language });
    complete();
  }

  async function oauth(resumeStep: number) {
    // Der Entwurf samt Job überlebt den Redirect und wandert danach in den Konto-Namensraum.
    saveOnboardingDraft({ step: resumeStep, job });
    markOAuthPending(getActiveScope());
    try {
      const { error } = await signInWithOAuthProvider("google");
      if (error) toast.error(t("error.signIn"));
    } catch {
      toast.error(t("error.signIn"));
    }
  }

  /** Escape hatch: never trap the user in the wizard. */
  function skipWizard() {
    clearOnboardingDraft();
    updateSettings({ onboarded: true, wizardCompletedAt: Date.now() });
    onDone();
  }

  async function signOutFromWizard() {
    const { ok } = await performSignOut();
    if (!ok) toast.error(t("set.account.cloud.signOutFailed"));
  }

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-background">
      <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col px-4 pt-6 pb-0">
        <header className="shrink-0">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium text-muted-foreground" data-testid="wizard-progress">
              {t("wiz.stepOf", {
                current: step + 1,
                total: WIZARD_STEPS.length,
                step: t(`wiz.step.${WIZARD_STEPS[step] ?? "language"}`),
              })}
            </p>
            {step === WIZARD_STEP_INDEX.data && authStatus === "signed_out" ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mt-2 min-h-11 min-w-11 shrink-0 text-muted-foreground"
                aria-label={t("action.close")}
                title={t("action.close")}
                onClick={skipWizard}
              >
                <X aria-hidden />
              </Button>
            ) : null}
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">
            {step === WIZARD_STEP_INDEX.language ? t("wiz.welcome.title") : t("wiz.title")}
          </h1>
          <div className="mt-3 flex gap-1" aria-hidden>
            {WIZARD_STEPS.map((key, i) => (
              <span
                key={key}
                className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-muted")}
              />
            ))}
          </div>
          {authStatus !== "signed_out" && session ? (
            <div className="mt-3 flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1"
                onClick={skipWizard}
              >
                {t("action.close")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 flex-1 text-muted-foreground"
                onClick={() => void signOutFromWizard()}
              >
                {t("set.account.cloud.signOut")}
              </Button>
            </div>
          ) : null}
        </header>

        <div className="mt-6 flex-1 space-y-4 pb-4">
          {step === WIZARD_STEP_INDEX.language ? (
            <Card title={t("wiz.language.title")} hint={t("wiz.language.hint")}>
              {LANGUAGES.map((l) => (
                <Choice
                  key={l.code}
                  label={l.native}
                  active={settings.language === l.code}
                  onClick={() => updateSettings({ language: l.code })}
                />
              ))}
              {cloudEnabled && authStatus === "signed_out" ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto min-h-11 w-full whitespace-normal"
                  data-testid="wizard-returning"
                  onClick={() => void oauth(WIZARD_STEP_INDEX.job)}
                >
                  {t("wiz.returning")}
                </Button>
              ) : null}
            </Card>
          ) : null}

          {step === WIZARD_STEP_INDEX.job ? (
            <Card title={t("wiz.firstJob.title")} hint={t("wiz.job.hint")}>
              <div className="grid gap-2">
                <Label htmlFor="ob-job">{t("wiz.firstJob.name")}</Label>
                <Input
                  id="ob-job"
                  className="min-h-11"
                  value={job.name}
                  placeholder={t("wiz.firstJob.namePlaceholder")}
                  onChange={(e) => patchJob({ name: e.target.value })}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="ob-rate">{t("wiz.rate.title")} (€)</Label>
                <Input
                  id="ob-rate"
                  aria-invalid={rateMissing}
                  aria-describedby={rateMissing ? "ob-rate-error" : undefined}
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  className="min-h-11"
                  value={job.rate}
                  onChange={(e) => patchJob({ rate: e.target.value })}
                />
                {rateMissing ? (
                  <p
                    id="ob-rate-error"
                    role="alert"
                    data-testid="wizard-rate-error"
                    className="text-sm text-destructive"
                  >
                    {t("wiz.rate.errorPositive")}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-2" role="group" aria-label={t("wiz.workMode.title")}>
                <p className="text-sm font-medium">{t("wiz.workMode.title")}</p>
                {SELECTABLE_WORK_MODES.map((m) => (
                  <Choice
                    key={m}
                    label={t(`mode.${m}`)}
                    hint={t(`wiz.workMode.explain.${m}`)}
                    active={job.mode === m}
                    onClick={() => patchJob({ mode: m })}
                  />
                ))}
              </div>

              {job.mode === "fest" ? (
                <div className="space-y-3 rounded-xl border p-3" data-testid="wizard-week">
                  <div
                    className="grid grid-cols-4 gap-2"
                    role="group"
                    aria-label={t("wiz.personalized.fest.title")}
                  >
                    {job.days.map((active, idx) => (
                      <button
                        key={weekdays[idx]}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          patchJob({ days: job.days.map((d, i) => (i === idx ? !d : d)) })
                        }
                        className={cn(
                          "min-h-11 min-w-0 whitespace-nowrap rounded-xl border !px-0 text-sm font-medium",
                          active ? "border-primary bg-primary/10" : "bg-background",
                        )}
                      >
                        {weekdays[idx]}
                      </button>
                    ))}
                  </div>
                  <div className="large-stack grid grid-cols-2 gap-2">
                    <div className="grid min-w-0 gap-1">
                      <Label htmlFor="ob-start">{t("wiz.help.startLabel")}</Label>
                      <Input
                        id="ob-start"
                        type="time"
                        className="min-h-11 min-w-0 px-2"
                        value={job.start}
                        onChange={(e) => e.target.value && patchJob({ start: e.target.value })}
                      />
                    </div>
                    <div className="grid min-w-0 gap-1">
                      <Label htmlFor="ob-end">{t("wiz.help.endLabel")}</Label>
                      <Input
                        id="ob-end"
                        type="time"
                        className="min-h-11 min-w-0 px-2"
                        value={job.end}
                        onChange={(e) => e.target.value && patchJob({ end: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor="ob-break">{t("wiz.help.breakLabel")}</Label>
                    <Input
                      id="ob-break"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      className="min-h-11"
                      value={job.breakMinutes}
                      onChange={(e) =>
                        patchJob({ breakMinutes: Math.max(0, Number(e.target.value) || 0) })
                      }
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("job.help.wochenstunden")} ·{" "}
                    {formatHours(weeklyPlanHours(jobFromDraft(job, "tmp", "#000")))}
                  </p>
                </div>
              ) : null}

              <FieldHelp>{t("wiz.job.defaults")}</FieldHelp>
            </Card>
          ) : null}

          {step === WIZARD_STEP_INDEX.data ? (
            <Card title={t("wiz.storage.title")} hint={t("wiz.storage.hint")}>
              {localMode ? (
                <>
                  <p className="text-sm">{t("wiz.demo.banner")}</p>
                  <FieldHelp>{t("wiz.local.backupHint")}</FieldHelp>
                </>
              ) : authStatus === "loading" ? (
                <div aria-busy="true" aria-label={t("a11y.loading")} className="space-y-2 py-2">
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : authStatus === "signed_in" ? (
                <p className="break-words text-sm text-muted-foreground">
                  {t("set.account.cloud.signedInAs", { email: session?.user.email ?? "" })}
                </p>
              ) : (
                <>
                  <StorageOption hint={t("wiz.cloud.demoHint")}>
                    <Button
                      type="button"
                      className="h-auto min-h-12 w-full whitespace-normal"
                      data-testid="wizard-local"
                      onClick={finishLocally}
                    >
                      {t("wiz.cloud.demoTest")}
                    </Button>
                  </StorageOption>
                  <StorageOption hint={t("wiz.cloud.hint")}>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-auto min-h-12 w-full whitespace-normal"
                      data-testid="wizard-google"
                      onClick={() => void oauth(WIZARD_STEP_INDEX.data)}
                    >
                      {t("wiz.cloud.google")}
                    </Button>
                  </StorageOption>
                </>
              )}
              <LegalLinks className="pt-1" />
            </Card>
          ) : null}
        </div>

        <footer
          className="sticky bottom-0 z-10 mt-auto flex gap-3 border-t bg-background/95 pt-3 backdrop-blur supports-[backdrop-filter]:bg-background/80"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}
        >
          {step > 0 ? (
            <Button
              variant="outline"
              className="min-h-11 shrink-0 px-4"
              onClick={() => goTo(step - 1)}
              aria-label={t("action.back")}
            >
              <ArrowLeft className="size-4" /> {t("action.back")}
            </Button>
          ) : null}
          {step < WIZARD_STEP_INDEX.data ? (
            <Button
              className="min-h-11 flex-1"
              onClick={() => goTo(step + 1)}
              disabled={step === WIZARD_STEP_INDEX.job && !jobReady}
            >
              {t("action.next")} <ArrowRight className="size-4" />
            </Button>
          ) : canFinish ? (
            <Button className="min-h-11 flex-1" onClick={finish}>
              <Check className="size-4" /> {t("action.finish")}
            </Button>
          ) : null}
        </footer>
      </div>
    </div>
  );
}

function StorageOption({ hint, children }: { hint: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border p-3">
      {children}
      <FieldHelp>{hint}</FieldHelp>
    </div>
  );
}

function FieldHelp({ children }: { children: React.ReactNode }) {
  return <p className="text-xs leading-snug text-muted-foreground">{children}</p>;
}

function Card({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-card">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Choice({
  label,
  hint,
  active,
  onClick,
}: {
  label: string;
  hint?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "min-h-11 w-full rounded-xl border px-4 py-3 text-left text-sm font-medium",
        active ? "border-primary bg-primary/10" : "bg-background",
      )}
    >
      <span className="block">{label}</span>
      {hint ? (
        <span className="mt-1 block text-xs font-normal text-muted-foreground">{hint}</span>
      ) : null}
    </button>
  );
}
