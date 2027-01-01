import { clearAiChatHistory } from "./ai-chat-history";
import { getCloudUserId, wipeLocalScopes } from "./cloud";
import { legacyConsumedBy } from "./import-offers";
import { canDiscardLegacy, discardLegacyData } from "./local-data-import";
import { clearNotifyFlags } from "./notify";
import { clearOAuthPending, DEMO_SCOPE, GUEST_SCOPE, scopeSuffix } from "./storage-scope";
import { getActiveScope } from "./store";

/**
 * Alle lokalen Daten dieses Geräts löschen: ohne Konto erfasste Daten, der Bestand des
 * angemeldeten Kontos und alte Daten ohne Besitzer. Die Cloud-Kopie bleibt unberührt, ebenso
 * lokale Daten ANDERER Konten auf diesem Gerät.
 */
export function clearAllLocalData(): void {
  const active = getActiveScope();
  const scopes =
    active.kind === "user" ? [DEMO_SCOPE, GUEST_SCOPE, active] : [DEMO_SCOPE, GUEST_SCOPE];
  const legacyOwner = legacyConsumedBy();
  const dropLegacy =
    canDiscardLegacy(active) || scopes.some((scope) => scopeSuffix(scope) === legacyOwner);
  const userId = getCloudUserId() ?? (active.kind === "user" ? active.userId : null);

  wipeLocalScopes(scopes);
  if (dropLegacy) discardLegacyData();
  if (userId) clearAiChatHistory(userId);
  clearNotifyFlags();
  clearOAuthPending();
}
