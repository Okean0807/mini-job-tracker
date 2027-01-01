import { useState } from "react";
import {
  KeyRound,
  Lock,
  LockOpen,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import {
  backupNow,
  changeVaultPassphrase,
  declineCloudConsent,
  grantCloudConsent,
  lockVault,
  probeCloudVault,
  resetCloudVault,
  setupCloudVault,
  unlockCloudVault,
  useSyncState,
  withdrawCloudConsent,
} from "@/lib/minijob/cloud";
import { VAULT_TTL_OPTIONS_MS, type VaultTtlOption } from "@/lib/minijob/crypto/consent";
import { MIN_PASSPHRASE_LENGTH } from "@/lib/minijob/crypto/envelope";
import {
  CloudVaultMissingError,
  vaultErrorKey,
  vaultSetupNeeded,
  vaultStatusKey,
} from "@/lib/minijob/vault-state";

function ttlLabelKey(opt: VaultTtlOption): string {
  switch (opt) {
    case "15m":
      return "cloud.vault.ttl15m";
    case "1h":
      return "cloud.vault.ttl1h";
    case "24h":
      return "cloud.vault.ttl24h";
    case "7d":
      return "cloud.vault.ttl7d";
  }
}

export function Art9ConsentDialog({
  open,
  onOpenChange,
  onGranted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGranted: () => void;
}) {
  const { t, lang } = useT();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);

  const fullPolicyText = `${t("cloud.consent.honestNotice")}\n${t("cloud.consent.healthNotice")}\n${t("cloud.consent.checkbox")}`;

  async function handleActivate() {
    if (!agreed) return;
    setBusy(true);
    try {
      await grantCloudConsent({ policyText: fullPolicyText, locale: lang });
      setAgreed(false);
      onOpenChange(false);
      onGranted();
    } catch {
      toast.error(t("error.sync"));
    } finally {
      setBusy(false);
    }
  }

  function handleCancel() {
    declineCloudConsent();
    setAgreed(false);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-primary" />
            {t("cloud.consent.title")}
          </DialogTitle>
          <DialogDescription className="text-left text-xs leading-relaxed">
            {t("cloud.consent.honestNotice")}
          </DialogDescription>
        </DialogHeader>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t("cloud.consent.healthNotice")}
        </p>
        <label className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-muted/30 p-3 text-xs">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 size-4 shrink-0"
            data-testid="art9-consent-checkbox"
          />
          <span>{t("cloud.consent.checkbox")}</span>
        </label>
        <DialogFooter className="gap-2 sm:justify-end">
          <Button variant="outline" onClick={handleCancel} disabled={busy}>
            {t("cloud.consent.cancel")}
          </Button>
          <Button
            onClick={() => void handleActivate()}
            disabled={!agreed || busy}
            data-testid="art9-consent-activate"
          >
            {t("cloud.consent.activate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function VaultSetupDialog({
  open,
  onOpenChange,
  accountEmail,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountEmail?: string | undefined;
}) {
  const { t } = useT();
  const { pendingPlaintextMigration } = useSyncState();
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [ttl, setTtl] = useState<VaultTtlOption>("24h");
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [recoverySaved, setRecoverySaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function resetFields() {
    setPassphrase("");
    setConfirm("");
    setOptIn(false);
    setTtl("24h");
    setRecoveryKey(null);
    setRecoverySaved(false);
    setError(null);
  }

  async function handleCreate() {
    setError(null);
    if ([...passphrase.normalize("NFKC")].length < MIN_PASSPHRASE_LENGTH) {
      setError(t("cloud.vault.passphraseTooShort"));
      return;
    }
    if (passphrase !== confirm) {
      setError(t("cloud.vault.passphraseMismatch"));
      return;
    }
    setBusy(true);
    try {
      const created = await setupCloudVault({
        passphrase,
        accountEmail,
        optIn,
        ttlMs: VAULT_TTL_OPTIONS_MS[ttl],
      });
      setPassphrase("");
      setConfirm("");
      setRecoveryKey(created.recoveryKey);
    } catch (err) {
      setError(t(vaultErrorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  async function handleFinishRecovery() {
    if (!recoverySaved) return;
    setBusy(true);
    try {
      await backupNow();
    } catch (err) {
      // First-sync conflict must stay visible: keep-local/keep-cloud choice
      // remains in SyncStatusRow instead of being silently swallowed.
      toast.error(t(vaultErrorKey(err)));
    } finally {
      setBusy(false);
      resetFields();
      onOpenChange(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && recoveryKey && !recoverySaved) return;
        if (!next) resetFields();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        {recoveryKey ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <KeyRound className="size-4 text-primary" />
                {t("cloud.vault.recoveryTitle")}
              </DialogTitle>
              <DialogDescription className="text-left text-xs leading-relaxed">
                {t("cloud.vault.recoveryHint")}
              </DialogDescription>
            </DialogHeader>
            <div
              className="select-all break-all rounded-lg border bg-muted/50 p-3 font-mono text-xs tracking-wider"
              data-testid="vault-recovery-key"
            >
              {recoveryKey}
            </div>
            <label className="flex items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={recoverySaved}
                onChange={(e) => setRecoverySaved(e.target.checked)}
                className="mt-0.5 size-4 shrink-0"
                data-testid="vault-recovery-confirm"
              />
              <span>{t("cloud.vault.recoveryConfirm")}</span>
            </label>
            <DialogFooter>
              <Button
                variant="outline"
                data-testid="vault-recovery-copy"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(recoveryKey);
                    toast.success(t("cloud.vault.recoveryCopied"));
                  } catch {
                    toast.error(t("cloud.vault.recoveryCopyFailed"));
                  }
                }}
              >
                {t("cloud.vault.recoveryCopy")}
              </Button>
              <Button
                onClick={() => void handleFinishRecovery()}
                disabled={!recoverySaved || busy}
                data-testid="vault-recovery-done"
              >
                {t("cloud.vault.recoveryDone")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <Lock className="size-4 text-primary" />
                {t("cloud.vault.setupTitle")}
              </DialogTitle>
              <DialogDescription className="text-left text-xs leading-relaxed">
                {t("cloud.vault.separatePasswordNotice")}
              </DialogDescription>
            </DialogHeader>
            {pendingPlaintextMigration ? (
              <p
                className="rounded-lg border border-border/70 bg-muted/30 p-3 text-xs leading-relaxed"
                data-testid="vault-plaintext-notice"
              >
                {t("cloud.vault.plaintextNotice")}
              </p>
            ) : null}
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="vault-setup-pass" className="text-xs">
                  {t("cloud.vault.passphraseLabel")}
                </Label>
                <Input
                  id="vault-setup-pass"
                  name="vault-passphrase"
                  type="password"
                  autoComplete="new-password"
                  minLength={MIN_PASSPHRASE_LENGTH}
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="vault-setup-confirm" className="text-xs">
                  {t("cloud.vault.passphraseConfirmLabel")}
                </Label>
                <Input
                  id="vault-setup-confirm"
                  name="vault-passphrase-confirm"
                  type="password"
                  autoComplete="new-password"
                  minLength={MIN_PASSPHRASE_LENGTH}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={optIn}
                  onChange={(e) => setOptIn(e.target.checked)}
                  className="size-4"
                />
                <span>{t("cloud.vault.stayUnlocked")}</span>
              </label>
              {optIn ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <Label htmlFor="vault-setup-ttl" className="text-xs text-muted-foreground">
                    {t("cloud.vault.ttlLabel")}
                  </Label>
                  <select
                    id="vault-setup-ttl"
                    value={ttl}
                    onChange={(e) => setTtl(e.target.value as VaultTtlOption)}
                    className="rounded-md border bg-background px-2 py-1 text-xs"
                  >
                    {(Object.keys(VAULT_TTL_OPTIONS_MS) as VaultTtlOption[]).map((opt) => (
                      <option key={opt} value={opt}>
                        {t(ttlLabelKey(opt))}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              {error ? <p className="text-xs text-destructive">{error}</p> : null}
            </div>
            <DialogFooter>
              <Button
                onClick={() => void handleCreate()}
                disabled={busy}
                data-testid="vault-create-btn"
              >
                {t("cloud.vault.createBtn")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function VaultUnlockDialog({
  open,
  onOpenChange,
  onOpenReset,
  onVaultMissing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenReset: () => void;
  /** In der Cloud liegt kein Tresor: weiter mit „Einrichten“. */
  onVaultMissing: () => void;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<"passphrase" | "recovery">("passphrase");
  const [passphrase, setPassphrase] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [ttl, setTtl] = useState<VaultTtlOption>("24h");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleUnlock() {
    setError(null);
    setBusy(true);
    try {
      await unlockCloudVault({
        ...(mode === "passphrase" ? { passphrase } : { recoveryKey }),
        optIn,
        ttlMs: VAULT_TTL_OPTIONS_MS[ttl],
      });
      setPassphrase("");
      setRecoveryKey("");
      onOpenChange(false);
    } catch (err) {
      if (err instanceof CloudVaultMissingError) {
        setPassphrase("");
        setRecoveryKey("");
        toast.info(t("cloud.vault.missingError"));
        onOpenChange(false);
        onVaultMissing();
      } else setError(t(vaultErrorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <LockOpen className="size-4 text-primary" />
            {t("cloud.vault.lockedTitle")}
          </DialogTitle>
          <DialogDescription className="text-left text-xs leading-relaxed">
            {t("cloud.vault.lockedHint")}
          </DialogDescription>
        </DialogHeader>
        <div className="large-stack grid grid-cols-[auto_minmax(0,1fr)] gap-2">
          <Button
            size="sm"
            variant={mode === "passphrase" ? "default" : "outline"}
            onClick={() => setMode("passphrase")}
          >
            {t("cloud.vault.unlockPassphraseTab")}
          </Button>
          <Button
            size="sm"
            variant={mode === "recovery" ? "default" : "outline"}
            onClick={() => setMode("recovery")}
          >
            {t("cloud.vault.unlockRecoveryTab")}
          </Button>
        </div>
        <div className="space-y-3">
          {mode === "passphrase" ? (
            <div className="space-y-1">
              <Label htmlFor="vault-unlock-pass" className="text-xs">
                {t("cloud.vault.passphraseLabel")}
              </Label>
              <Input
                id="vault-unlock-pass"
                name="vault-passphrase"
                type="password"
                autoComplete="current-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="vault-unlock-recovery" className="text-xs">
                {t("cloud.vault.recoveryInputLabel")}
              </Label>
              <Input
                id="vault-unlock-recovery"
                name="vault-recovery-key"
                type="text"
                autoComplete="off"
                value={recoveryKey}
                onChange={(e) => setRecoveryKey(e.target.value)}
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={optIn}
              onChange={(e) => setOptIn(e.target.checked)}
              className="size-4"
            />
            <span>{t("cloud.vault.stayUnlocked")}</span>
          </label>
          {optIn ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <Label htmlFor="vault-unlock-ttl" className="text-xs text-muted-foreground">
                {t("cloud.vault.ttlLabel")}
              </Label>
              <select
                id="vault-unlock-ttl"
                value={ttl}
                onChange={(e) => setTtl(e.target.value as VaultTtlOption)}
                className="rounded-md border bg-background px-2 py-1 text-xs"
              >
                {(Object.keys(VAULT_TTL_OPTIONS_MS) as VaultTtlOption[]).map((opt) => (
                  <option key={opt} value={opt}>
                    {t(ttlLabelKey(opt))}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-xs text-destructive" data-testid="vault-unlock-error">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            onClick={() => {
              onOpenChange(false);
              onOpenReset();
            }}
          >
            {t("cloud.vault.resetBtn")}
          </Button>
          <Button
            onClick={() => void handleUnlock()}
            disabled={busy}
            data-testid="vault-unlock-btn"
          >
            {t("cloud.vault.unlockBtn")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function VaultChangePassphraseDialog({
  open,
  onOpenChange,
  accountEmail,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountEmail?: string | undefined;
}) {
  const { t } = useT();
  const [currentPass, setCurrentPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit() {
    setError(null);
    if ([...newPass.normalize("NFKC")].length < MIN_PASSPHRASE_LENGTH) {
      setError(t("cloud.vault.passphraseTooShort"));
      return;
    }
    if (newPass !== confirmPass) {
      setError(t("cloud.vault.passphraseMismatch"));
      return;
    }
    setBusy(true);
    try {
      await changeVaultPassphrase({
        currentPassphrase: currentPass,
        newPassphrase: newPass,
        accountEmail,
      });
      setCurrentPass("");
      setNewPass("");
      setConfirmPass("");
      toast.success(t("cloud.vault.changePassSuccess"));
      onOpenChange(false);
    } catch (err) {
      setError(t(vaultErrorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">{t("cloud.vault.changePassTitle")}</DialogTitle>
          <DialogDescription className="text-left text-xs">
            {t("cloud.vault.separatePasswordNotice")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="vault-cur-pass" className="text-xs">
              {t("cloud.vault.currentPassLabel")}
            </Label>
            <Input
              id="vault-cur-pass"
              name="vault-passphrase"
              type="password"
              autoComplete="current-password"
              value={currentPass}
              onChange={(e) => setCurrentPass(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="vault-new-pass" className="text-xs">
              {t("cloud.vault.newPassLabel")}
            </Label>
            <Input
              id="vault-new-pass"
              name="vault-new-passphrase"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSPHRASE_LENGTH}
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="vault-new-pass-confirm" className="text-xs">
              {t("cloud.vault.passphraseConfirmLabel")}
            </Label>
            <Input
              id="vault-new-pass-confirm"
              name="vault-new-passphrase-confirm"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSPHRASE_LENGTH}
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
            />
          </div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button onClick={() => void handleSubmit()} disabled={busy}>
            {t("cloud.vault.changePassBtn")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function VaultResetDialog({
  open,
  onOpenChange,
  accountEmail,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountEmail?: string | undefined;
}) {
  const { t } = useT();
  const [confirm1, setConfirm1] = useState(false);
  const [confirm2, setConfirm2] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [recoverySaved, setRecoverySaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleReset() {
    setError(null);
    if (!confirm1 || !confirm2) return;
    if ([...passphrase.normalize("NFKC")].length < MIN_PASSPHRASE_LENGTH) {
      setError(t("cloud.vault.passphraseTooShort"));
      return;
    }
    setBusy(true);
    try {
      const created = await resetCloudVault({
        passphrase,
        accountEmail,
        optIn: false,
      });
      setPassphrase("");
      setRecoveryKey(created.recoveryKey);
      toast.success(t("cloud.vault.resetSuccess"));
    } catch (err) {
      setError(t(vaultErrorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        {recoveryKey ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-base">{t("cloud.vault.recoveryTitle")}</DialogTitle>
              <DialogDescription className="text-left text-xs">
                {t("cloud.vault.recoveryHint")}
              </DialogDescription>
            </DialogHeader>
            <div className="select-all break-all rounded-lg border bg-muted/50 p-3 font-mono text-xs">
              {recoveryKey}
            </div>
            <label className="flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={recoverySaved}
                onChange={(e) => setRecoverySaved(e.target.checked)}
                className="mt-0.5 size-4"
              />
              <span>{t("cloud.vault.recoveryConfirm")}</span>
            </label>
            <DialogFooter>
              <Button
                disabled={!recoverySaved}
                onClick={() => {
                  setRecoveryKey(null);
                  setRecoverySaved(false);
                  setConfirm1(false);
                  setConfirm2(false);
                  onOpenChange(false);
                }}
              >
                {t("cloud.vault.recoveryDone")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base text-destructive">
                <ShieldAlert className="size-4" />
                {t("cloud.vault.resetTitle")}
              </DialogTitle>
              <DialogDescription className="text-left text-xs leading-relaxed">
                {t("cloud.vault.resetWarning")}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={confirm1}
                  onChange={(e) => setConfirm1(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>{t("cloud.vault.resetConfirm1")}</span>
              </label>
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={confirm2}
                  onChange={(e) => setConfirm2(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>{t("cloud.vault.resetConfirm2")}</span>
              </label>
              <div className="space-y-1">
                <Label htmlFor="vault-reset-pass" className="text-xs">
                  {t("cloud.vault.newPassLabel")}
                </Label>
                <Input
                  id="vault-reset-pass"
                  name="vault-passphrase"
                  type="password"
                  autoComplete="new-password"
                  minLength={MIN_PASSPHRASE_LENGTH}
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                />
              </div>
              {error ? <p className="text-xs text-destructive">{error}</p> : null}
            </div>
            <DialogFooter>
              <Button
                variant="destructive"
                disabled={!confirm1 || !confirm2 || busy}
                onClick={() => void handleReset()}
              >
                <RotateCcw className="size-4" /> {t("cloud.vault.resetBtn")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function CloudVaultPanel({ accountEmail }: { accountEmail?: string | undefined }) {
  const { t } = useT();
  const sync = useSyncState();
  const [consentOpen, setConsentOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [changePassOpen, setChangePassOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const consentLabel =
    sync.consentStatus === "granted"
      ? t("cloud.consent.statusGranted")
      : sync.consentStatus === "declined"
        ? t("cloud.consent.statusDeclined")
        : sync.consentStatus === "withdrawing"
          ? t("cloud.consent.statusWithdrawing")
          : sync.consentStatus === "withdrawn"
            ? t("cloud.consent.statusWithdrawn")
            : sync.consentStatus === "deletion_failed"
              ? t("cloud.consent.deletionFailed")
              : t("cloud.consent.statusNotAsked");

  const setupNeeded = vaultSetupNeeded(sync);

  /** Ein bereits vorhandener Tresor wird entsperrt, nie durch einen zweiten ersetzt. */
  async function openVaultDialog() {
    try {
      if ((await probeCloudVault()) === "unlock") setUnlockOpen(true);
      else setSetupOpen(true);
    } catch (err) {
      toast.error(t(vaultErrorKey(err)));
    }
  }

  async function handleWithdraw() {
    setBusy(true);
    try {
      await withdrawCloudConsent();
      toast.success(t("cloud.consent.statusWithdrawn"));
    } catch {
      toast.error(t("cloud.consent.deletionFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleLock() {
    setBusy(true);
    try {
      await lockVault();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="space-y-2.5 rounded-xl border border-border/60 bg-muted/20 p-3"
      data-testid="cloud-vault-panel"
    >
      <p className="text-xs font-medium">{consentLabel}</p>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {t("cloud.consent.honestNotice")}
      </p>

      {sync.consentStatus === "deletion_failed" ? (
        <Button
          size="sm"
          variant="destructive"
          disabled={busy}
          onClick={() => void handleWithdraw()}
          data-testid="cloud-retry-withdraw-btn"
        >
          <Trash2 className="size-3.5" /> {t("cloud.consent.retryWithdrawBtn")}
        </Button>
      ) : sync.consentStatus !== "granted" ? (
        <Button
          size="sm"
          disabled={busy || sync.consentStatus === "withdrawing"}
          onClick={() => setConsentOpen(true)}
          data-testid="cloud-enable-consent-btn"
        >
          <ShieldCheck className="size-3.5" /> {t("cloud.consent.enableBtn")}
        </Button>
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] text-muted-foreground">{t(vaultStatusKey(sync))}</p>
          <div className="flex flex-wrap gap-2">
            {setupNeeded ? (
              <Button
                size="sm"
                onClick={() => setSetupOpen(true)}
                disabled={busy}
                data-testid="cloud-setup-vault-btn"
              >
                <Lock className="size-3.5" /> {t("cloud.vault.setupTitle")}
              </Button>
            ) : !sync.vaultUnlocked || sync.status === "locked" ? (
              <Button
                size="sm"
                onClick={() => setUnlockOpen(true)}
                disabled={busy}
                data-testid="cloud-unlock-vault-btn"
              >
                <LockOpen className="size-3.5" /> {t("cloud.vault.unlockBtn")}
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleLock()}
                  disabled={busy}
                  data-testid="cloud-lock-vault-btn"
                >
                  <Lock className="size-3.5" /> {t("cloud.vault.lockBtn")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setChangePassOpen(true)}
                  disabled={busy}
                >
                  <KeyRound className="size-3.5" /> {t("cloud.vault.changePassBtn")}
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="destructive"
              onClick={() => void handleWithdraw()}
              disabled={busy}
              data-testid="cloud-withdraw-btn"
            >
              <Trash2 className="size-3.5" /> {t("cloud.consent.withdrawBtn")}
            </Button>
          </div>
        </div>
      )}

      <Art9ConsentDialog
        open={consentOpen}
        onOpenChange={setConsentOpen}
        onGranted={() => void openVaultDialog()}
      />
      <VaultSetupDialog open={setupOpen} onOpenChange={setSetupOpen} accountEmail={accountEmail} />
      <VaultUnlockDialog
        open={unlockOpen}
        onOpenChange={setUnlockOpen}
        onOpenReset={() => setResetOpen(true)}
        onVaultMissing={() => setSetupOpen(true)}
      />
      <VaultChangePassphraseDialog
        open={changePassOpen}
        onOpenChange={setChangePassOpen}
        accountEmail={accountEmail}
      />
      <VaultResetDialog open={resetOpen} onOpenChange={setResetOpen} accountEmail={accountEmail} />
    </div>
  );
}
