import { useState } from "react";

import {
  VaultResetDialog,
  VaultSetupDialog,
  VaultUnlockDialog,
} from "@/components/minijob/CloudVaultControls";
import { useAuthSession } from "@/hooks/use-auth-session";

export type VaultDialogMode = "unlock" | "setup";

/**
 * Die regulären Tresor-Dialoge, geöffnet aus der Kapsel (lazy geladen). Der Modus steht beim Öffnen
 * fest: Nach dem Anlegen gilt der Tresor als offen, der Dialog zeigt aber noch den
 * Wiederherstellungsschlüssel und darf dabei nicht wechseln.
 */
export default function VaultUnlockHost({
  mode,
  onModeChange,
}: {
  mode: VaultDialogMode | null;
  onModeChange: (mode: VaultDialogMode | null) => void;
}) {
  const { session } = useAuthSession();
  const [resetOpen, setResetOpen] = useState(false);
  const accountEmail = session?.user.email ?? undefined;
  return (
    <>
      <VaultUnlockDialog
        open={mode === "unlock"}
        onOpenChange={(open) => onModeChange(open ? "unlock" : null)}
        onOpenReset={() => setResetOpen(true)}
        onVaultMissing={() => onModeChange("setup")}
      />
      <VaultSetupDialog
        open={mode === "setup"}
        onOpenChange={(open) => onModeChange(open ? "setup" : null)}
        accountEmail={accountEmail}
      />
      <VaultResetDialog open={resetOpen} onOpenChange={setResetOpen} accountEmail={accountEmail} />
    </>
  );
}
