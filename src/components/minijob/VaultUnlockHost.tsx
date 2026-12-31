import { useState } from "react";

import { VaultResetDialog, VaultUnlockDialog } from "@/components/minijob/CloudVaultControls";
import { useAuthSession } from "@/hooks/use-auth-session";

/** Die regulären Tresor-Dialoge, geöffnet aus der Kapsel (lazy geladen). */
export default function VaultUnlockHost({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { session } = useAuthSession();
  const [resetOpen, setResetOpen] = useState(false);
  return (
    <>
      <VaultUnlockDialog
        open={open}
        onOpenChange={onOpenChange}
        onOpenReset={() => setResetOpen(true)}
      />
      <VaultResetDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        accountEmail={session?.user.email ?? undefined}
      />
    </>
  );
}
