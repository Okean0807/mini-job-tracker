import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import { isCloudEnabled } from "@/lib/minijob/feature-flags";
import {
  authSessionStatus,
  bindAuthSession,
  type AuthSessionStatus,
} from "@/lib/minijob/auth-session";

export type { AuthSessionStatus };

export type AuthSessionState = {
  status: AuthSessionStatus;
  session: Session | null;
};

/**
 * Shared auth UI state: subscribe-first via bindAuthSession.
 * Starts as `loading` so consumers do not treat pre-hydrate null as signed_out.
 */
export function useAuthSession(): AuthSessionState {
  const [session, setSession] = useState<Session | null>(null);
  // D-29 (v1.0): ohne Cloud nie ein Supabase-Zugriff; immer „nicht angemeldet“.
  const cloud = isCloudEnabled();
  const [phase, setPhase] = useState<"pending" | "ready">("pending");

  useEffect(() => {
    if (!cloud) {
      setPhase("ready");
      return undefined;
    }
    try {
      return bindAuthSession(supabase, (next) => {
        setSession(next);
        setPhase("ready");
      });
    } catch (error) {
      console.error("[useAuthSession] Supabase auth unavailable", error);
      setSession(null);
      setPhase("ready");
      return undefined;
    }
  }, [cloud]);

  return { status: authSessionStatus(phase, session), session };
}
