/**
 * v1.2 (T-48): Zugriff auf `public.backup_snapshots` (unveränderliche, E2E-verschlüsselte
 * Backup-Versionen) und der Listen-Cache der UI. Kennt weder Schlüssel noch Sync-Metadaten –
 * Ablauf und Konto-/Einwilligungsprüfungen liegen in `cloud.ts`.
 */
import { useSyncExternalStore } from "react";

import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

import {
  EnvelopeCorruptError,
  isEncryptedEnvelopeV1,
  type EncryptedEnvelopeV1,
} from "./crypto/envelope";
import type { AppData } from "./types";

export const MAX_SNAPSHOTS = 10;
export const AUTO_SNAPSHOT_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type SnapshotReason = "manual" | "auto_daily" | "pre_restore";

export type BackupSnapshotMeta = {
  id: string;
  created_at: string;
  reason: SnapshotReason;
  source_rev: number;
};

export type CreateSnapshotOptions = {
  reason: SnapshotReason;
  sourceRev: number;
  consentEpoch: number;
};

export type SnapshotSummary = {
  jobsCount: number;
  entriesCount: number;
  dateRange: { from: string; to: string } | null;
};

export type SnapshotListState = {
  status: "idle" | "loading" | "ready" | "error";
  items: BackupSnapshotMeta[];
};

const EMPTY: SnapshotListState = { status: "idle", items: [] };
let listState: SnapshotListState = EMPTY;
/** Erhöht bei jedem Reset: eine späte Antwort darf den geleerten Cache nicht wieder füllen. */
let generation = 0;
const listeners = new Set<() => void>();

function setListState(next: SnapshotListState): void {
  listState = next;
  listeners.forEach((l) => l());
}

export function getSnapshotListState(): SnapshotListState {
  return listState;
}

export function useSnapshotListState(): SnapshotListState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSnapshotListState,
    getSnapshotListState,
  );
}

export function resetSnapshotList(): void {
  generation += 1;
  if (listState !== EMPTY) setListState(EMPTY);
}

/** Abfrage lief ins Zeitlimit: nicht dauerhaft „lädt" anzeigen. */
export function failSnapshotList(): void {
  if (listState.status === "loading") setListState({ status: "error", items: [] });
}

/** Tabelle (noch) nicht vorhanden: dann existiert auch kein Verlauf. */
function isMissingTable(error: { code?: string }): boolean {
  return error.code === "42P01" || error.code === "PGRST205";
}

export async function fetchSnapshotList(userId: string): Promise<BackupSnapshotMeta[]> {
  const started = generation;
  setListState({ status: "loading", items: listState.items });
  const fail = (error: unknown): never => {
    if (started === generation) setListState({ status: "error", items: [] });
    throw error;
  };
  let result;
  try {
    result = await supabase
      .from("backup_snapshots")
      .select("id, created_at, reason, source_rev")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(MAX_SNAPSHOTS);
  } catch (error) {
    return fail(error);
  }
  if (result.error) return fail(result.error);
  const items = result.data as BackupSnapshotMeta[];
  if (started !== generation) return [];
  setListState({ status: "ready", items });
  return items;
}

export async function fetchLatestSnapshotAt(userId: string): Promise<number | null> {
  const { data, error } = await supabase
    .from("backup_snapshots")
    .select("created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  const latest = data[0]?.created_at;
  return latest ? Date.parse(latest) : null;
}

export function isAutoSnapshotDue(latestAt: number | null, now = Date.now()): boolean {
  return latestAt === null || now - latestAt >= AUTO_SNAPSHOT_INTERVAL_MS;
}

export async function insertSnapshot(
  userId: string,
  envelope: EncryptedEnvelopeV1,
  { reason, sourceRev, consentEpoch }: CreateSnapshotOptions,
): Promise<void> {
  if (!isEncryptedEnvelopeV1(envelope)) throw new EnvelopeCorruptError();
  const { error } = await supabase.from("backup_snapshots").insert({
    user_id: userId,
    reason,
    source_rev: sourceRev,
    payload: envelope as unknown as Json,
    consent_epoch: consentEpoch,
  });
  if (error) throw error;
}

export async function fetchSnapshotEnvelope(
  userId: string,
  snapshotId: string,
): Promise<EncryptedEnvelopeV1> {
  const { data, error } = await supabase
    .from("backup_snapshots")
    .select("payload")
    .eq("user_id", userId)
    .eq("id", snapshotId)
    .maybeSingle();
  if (error) throw error;
  if (!isEncryptedEnvelopeV1(data?.payload)) throw new EnvelopeCorruptError();
  return data.payload;
}

export async function deleteAllSnapshots(userId: string): Promise<void> {
  const { error } = await supabase.from("backup_snapshots").delete().eq("user_id", userId);
  if (error && !isMissingTable(error)) throw error;
}

/** Kontroll-Lesen nach dem Widerruf: `true` = keine Version mehr vorhanden. */
export async function verifyNoSnapshots(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("backup_snapshots")
    .select("id")
    .eq("user_id", userId)
    .limit(1);
  if (error) return isMissingTable(error);
  return data.length === 0;
}

export function summarizeSnapshot(data: AppData): SnapshotSummary {
  const dates = data.shifts.map((s) => s.date).sort();
  const from = dates[0];
  const to = dates[dates.length - 1];
  return {
    jobsCount: data.jobs.length,
    entriesCount: data.shifts.length,
    dateRange: from && to ? { from, to } : null,
  };
}
