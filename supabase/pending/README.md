# Pending (NOT applied) migrations

Files here are NOT part of the Supabase migration chain and are NOT applied by
Supabase Branching / `db push`.

- `20260930220000_p1_ai_rate_limit_rls.sql` — enables RLS on `public.ai_rate_limits`.
  Verified 2026-10-11 and re-verified 2026-10-12 (read-only catalog check, see docs/security/ai-rate-limits-rls-audit.md): NOT applied in production
  (`relrowsecurity = false`). Table privileges for anon/authenticated are revoked,
  so access is only via the SECURITY DEFINER function `consume_ai_rate_limit`.
  To apply: move back into `supabase/migrations/` with a new version newer than
  the latest applied remote version, after explicit approval.
- `20261012160000_p2_documents_no_direct_client_write.sql` — no longer pending: the
  file lives in `supabase/migrations/` (C-1). It becomes part of the production chain
  only when merged to `main` and applied through the normal Supabase migration
  channel; until then production still has both policies (last read-only check:
  see `docs/security/late-upload-after-account-deletion.md`). The SQL header line
  "PENDING (NOT applied)" is historical and intentionally left unchanged (file hash
  pinned by `src/lib/security/supabase-migrations-guard.test.ts`). Drops the direct
  client INSERT/UPDATE policies on `storage.objects` for bucket `documents`
  (late-upload window after account deletion; app uploads only via
  `upload-document`).
  Rollback: `rollback/20261012160000_p2_documents_no_direct_client_write.rollback.sql`,
  applied through the same channel as the forward change (a new migration file in
  `supabase/migrations/` merged via PR), never as ad-hoc SQL.
- `20261014100000_p2_ai_rate_limit_server_clock.sql` — no longer pending: moved to
  `supabase/migrations/` (F-1, t604) after the author DB run on an isolated, socket-only
  PostgreSQL 17.6 (`scripts/db-tests/f1_isolated_run.sh`). `consume_ai_rate_limit` ignores
  the caller-supplied `p_now_ms` and uses the server clock, read after the per-user row
  lock; stamps more than 1 s in the future are discarded. Signature, return type,
  SECURITY DEFINER, search_path and grants unchanged. It takes effect in production only
  when merged to `main`; independent QA DB run and owner approval are still required.
  Rollback: function body from `supabase/migrations/20260930192406_p1_ai_rate_limit.sql`,
  shipped as a new migration. **Rollback re-opens F-1** (caller-controlled `p_now_ms`
  bypass) — emergency use only.
- `20261214000000_v11_cloud_consent_and_e2e_guard.sql` — no longer pending: moved to
  `supabase/migrations/` (T-46a) after isolated PostgreSQL 17 verification (forward x2
  idempotency, trigger `42501` without consent & post-withdraw, `CHECK` `23514` on
  plaintext & `kdf.iter < 600000`, atomic `withdraw_cloud_consent`, rollback x2
  idempotency). Takes effect in production only when v1.1 is merged into `main`.
  Rollback: `rollback/20261214000000_v11_cloud_consent_and_e2e_guard.rollback.sql`.
- `20261224000000_v12_backup_snapshots.sql` lives in `supabase/migrations/` (T-48). Verified
  on an isolated PostgreSQL 16 (`scripts/db-tests/v12_snapshots_run.sh`); Supabase Preview run
  and owner approval are still required before merging into `main`.
  Rollback: `20261224000000_v12_backup_snapshots.rollback.sql` (this directory).

