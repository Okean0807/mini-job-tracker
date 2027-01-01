import { APP_VERSION } from "@/lib/app-version";
import type { AppData } from "./types";

/** JSON-Sicherung. `appVersion` ist nur Herkunftsangabe: der Import liest sie nicht. */
export function jsonBackupText(data: AppData): string {
  return JSON.stringify({ appVersion: APP_VERSION, ...data }, null, 2);
}
