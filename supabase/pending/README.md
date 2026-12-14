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
- `20261214000000_v11_cloud_consent_and_e2e_guard.sql` — PENDING (NOT applied, T-44).
  Adds `public.user_cloud_consent` (RLS + `SECURITY DEFINER` RPCs `grant_cloud_consent`
  and `withdraw_cloud_consent` with atomic `backups` delete), `BEFORE INSERT OR UPDATE`
  trigger `enforce_backups_consent()` (SQLSTATE `42501` → `cloud-cas.ts` `forbidden`),
  and `CHECK` constraint `backups_payload_e2e_v1_check` (`NOT VALID`) rejecting plaintext
  writes on `public.backups.payload`. See `docs/security/V1_1_CLOUD_E2E_SPEC.md` §3.3.
  Rollback: `rollback/20261214000000_v11_cloud_consent_and_e2e_guard.rollback.sql`.

