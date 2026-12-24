import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// supabase/migrations/ must equal the PRODUCTION migration history 1:1.
// Supabase GitHub integration has "Deploy to production" ON for main:
// any extra file here would be applied to the production DB on push.
const MIGRATIONS_DIR = resolve(process.cwd(), "supabase/migrations");

const EXPECTED = [
  "20260812221841_87a89883-538d-4966-9495-bdf2a0d1f782.sql",
  "20260813100911_c98cc035-089e-4220-8003-91c7596fec6a.sql",
  "20260813101912_845f16ab-c9cb-4900-b013-a9ffec85fe56.sql",
  "20260930192358_p1_account_isolation_documents.sql",
  "20260930192401_p1_document_upload_hardening.sql",
  "20260930192403_p1_storage_policy_drift_hardening.sql",
  "20260930192406_p1_ai_rate_limit.sql",
  "20260930192446_p1_security_definer_execute_hardening.sql",
  "20260930192515_p1_rls_performance_hardening.sql",
  // C-1: applied to production by merging this file into main (Supabase GitHub integration).
  "20261012160000_p2_documents_no_direct_client_write.sql",
  // F-1: moved from supabase/pending after the isolated PG 17.6 author DB run (t604);
  // applied to production only when merged into main.
  "20261014100000_p2_ai_rate_limit_server_clock.sql",
  // T-46a (v1.1): moved from supabase/pending after isolated PG 17 forward/42501/23514/rollback run;
  // applied to production only when v1.1 is merged into main.
  "20261214000000_v11_cloud_consent_and_e2e_guard.sql",
  // T-48 (v1.2): verified by scripts/db-tests/v12_snapshots_run.sh (isolated PG 16);
  // applied to production only when v1.2 is merged into main.
  "20261224000000_v12_backup_snapshots.sql",
];

// Pinned SHA-256 of migration file bytes.
// 192358/192401/192403/192406: repo files renamed unchanged (blob-identical to
//   3af8a08); SQL-equivalent to remote statements, NOT byte-identical
//   (comments/whitespace differ).
// 192446/192515: file content = remote schema_migrations.statements[1] + one
//   trailing LF.
// This pins the known list only; it cannot detect drift made directly in the
// remote database.
const PINNED_SHA256: Record<string, string> = {
  "20260930192358_p1_account_isolation_documents.sql":
    "656c541026ce2aa9bfff1509522b1f84aebcf74a20271b71d1b29462bef60d9a",
  "20260930192401_p1_document_upload_hardening.sql":
    "1707657ecaa1c780b7f0000a057c4aaad4151550e9381e13ffc39aa87e9d698a",
  "20260930192403_p1_storage_policy_drift_hardening.sql":
    "89fb84f845f91baa85d4930f494a10a47912c1cbe7af74164894aac55e7c1a51",
  "20260930192406_p1_ai_rate_limit.sql":
    "73e6131313afac3f9fbf12d8188dc28cad4c0637b5f678d19e951c66287110f8",
  "20260930192446_p1_security_definer_execute_hardening.sql":
    "06cf41f6f3476f72a4aa3e915b31f09af7c8606535c24e63a475c9c571d18419",
  "20260930192515_p1_rls_performance_hardening.sql":
    "d9f99e9f075da2c14847105e73a13ae97be4a6b605703e440de818905a779ae5",
  // byte-identical to the QA-reviewed supabase/pending file at 4bbab7a
  "20261012160000_p2_documents_no_direct_client_write.sql":
    "e990bda08787f279ddb6fbf3e616c450d4a9bd1ea76e3a16c33bc9ea81c342bf",
  // the exact bytes exercised by scripts/db-tests/f1_isolated_run.sh (PG 17.6, t604)
  "20261014100000_p2_ai_rate_limit_server_clock.sql":
    "f6ea596997a98430c298916de8873809c3991a4875bab017b47f3566c30d30da",
  // verified on isolated PG 17 (forward x2, 42501, 23514, rollback x2) in T-46a
  "20261214000000_v11_cloud_consent_and_e2e_guard.sql":
    "5c43d2cdcafebd19afca2678ff86b83dc81f8e154605e4518e1bdca1ad28f180",
  // the exact bytes exercised by scripts/db-tests/v12_snapshots_run.sh (PG 16)
  "20261224000000_v12_backup_snapshots.sql":
    "69b51197cdfb60109690441ae8d1b267d4e817702a7eb7808efcd20cd8411927",
};

const read = (f: string) => readFileSync(resolve(MIGRATIONS_DIR, f));

describe("supabase migrations guard (must mirror production history)", () => {
  const files = readdirSync(MIGRATIONS_DIR).sort();

  it("contains exactly the 13 expected migration files", () => {
    expect(files).toEqual(EXPECTED);
  });

  it("does not contain the not-yet-applied ai_rate_limit_rls migration", () => {
    expect(files).not.toContain("20260930220000_p1_ai_rate_limit_rls.sql");
  });

  it("has unique, ascending versions", () => {
    const versions = files.map((f) => f.split("_")[0]);
    expect(new Set(versions).size).toBe(versions.length);
    expect([...versions].sort()).toEqual(versions);
  });

  it("explicitly contains restored remote migrations 192446 and 192515", () => {
    expect(files).toContain("20260930192446_p1_security_definer_execute_hardening.sql");
    expect(files).toContain("20260930192515_p1_rls_performance_hardening.sql");
  });

  it("pins SHA-256 of P1 migration files (renamed 4 + restored 2)", () => {
    for (const [f, hash] of Object.entries(PINNED_SHA256)) {
      expect(files).toContain(f);
      expect(createHash("sha256").update(read(f)).digest("hex")).toBe(hash);
    }
  });

  it("20261012160000 only drops the two direct-write policies", () => {
    const sql = read("20261012160000_p2_documents_no_direct_client_write.sql")
      .toString("utf8")
      .split("\n")
      .filter((l) => l.trim() && !l.trim().startsWith("--"));
    expect(sql).toEqual([
      'drop policy if exists "Users upload own document files" on storage.objects;',
      'drop policy if exists "Users update own document files" on storage.objects;',
    ]);
  });

  it("192515 keeps its policy statements", () => {
    const sql = read("20260930192515_p1_rls_performance_hardening.sql").toString("utf8");
    for (const p of [
      "Users manage own backup",
      "Users manage own documents",
      "Users manage own folders",
      "Users read own document files",
      "Users upload own document files",
      "Users update own document files",
      "Users delete own document files",
    ]) {
      expect(sql).toContain(`CREATE POLICY "${p}"`);
    }
  });
});
