import { useEffect, useState } from "react";

import type { RunningTimer } from "@/lib/minijob/types";

/** Aktuelle Zeit im Sekundentakt, solange die Stempeluhr läuft. */
export function useTimerNow(timer: RunningTimer | null | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!timer) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);
  return now;
}
