/**
 * Test-Double für `supabase.from("backup_snapshots")` (v1.2). Bildet nur die von der App genutzten
 * Aufrufketten nach; RLS, CHECK und Trigger prüft `scripts/db-tests/v12_snapshots_run.sh`.
 */
export interface SnapshotRow {
  id: string;
  user_id: string;
  created_at: string;
  reason: string;
  source_rev: number;
  payload: unknown;
  consent_epoch: number;
}

export interface SnapshotsDouble {
  rows: SnapshotRow[];
  /** Fehler für den nächsten Zugriff der jeweiligen Art (bleibt bis zum Zurücksetzen aktiv). */
  failInsert: { code: string } | null;
  failSelect: { code: string } | null;
  selects: number;
}

const MAX_ROWS = 10;
let sequence = 0;

export function makeSnapshotsTable(db: SnapshotsDouble) {
  type Result = { data: unknown; error: { code: string } | null };
  function query(rows: SnapshotRow[]) {
    const result = (): Result => {
      db.selects += 1;
      return db.failSelect
        ? { data: null, error: db.failSelect }
        : { data: structuredClone(rows), error: null };
    };
    return {
      eq: (column: "id" | "user_id", value: string) =>
        query(rows.filter((r) => r[column] === value)),
      order: () => query([...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))),
      limit: async (n: number) => {
        const r = result();
        return Array.isArray(r.data) ? { ...r, data: r.data.slice(0, n) } : r;
      },
      maybeSingle: async () => {
        const r = result();
        return Array.isArray(r.data) ? { ...r, data: r.data[0] ?? null } : r;
      },
    };
  }
  return {
    select: () => query(db.rows),
    insert: async (row: Omit<SnapshotRow, "id" | "created_at">) => {
      if (db.failInsert) return { error: db.failInsert };
      sequence += 1;
      db.rows.unshift({
        ...structuredClone(row),
        id: `snap-${sequence}`,
        created_at: new Date().toISOString(),
      });
      db.rows.splice(MAX_ROWS);
      return { error: null };
    },
    delete: () => ({
      eq: async (_column: string, userId: string) => {
        db.rows = db.rows.filter((r) => r.user_id !== userId);
        return { error: null };
      },
    }),
  };
}
