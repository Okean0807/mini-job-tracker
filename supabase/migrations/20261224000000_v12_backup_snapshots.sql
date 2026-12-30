-- v1.2 (T-48): immutable, E2E-encrypted history of cloud backups (max. 10 per user).
-- Idempotent. Rollback: supabase/pending/20261224000000_v12_backup_snapshots.rollback.sql

-- ---------------------------------------------------------------------------
-- 1. Table, index, privileges, RLS (no UPDATE: snapshots are immutable)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.backup_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason TEXT NOT NULL CHECK (reason IN ('manual', 'auto_daily', 'pre_restore')),
  source_rev BIGINT NOT NULL DEFAULT 0,
  payload JSONB NOT NULL,
  consent_epoch BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS backup_snapshots_user_created_idx
  ON public.backup_snapshots (user_id, created_at DESC);

-- Column-level INSERT: `id` and `created_at` are always assigned by the server, so a client
-- clock can neither reorder the history nor steer the retention below.
REVOKE ALL ON public.backup_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.backup_snapshots TO authenticated;
GRANT INSERT (user_id, reason, source_rev, payload, consent_epoch)
  ON public.backup_snapshots TO authenticated;
GRANT ALL ON public.backup_snapshots TO service_role;

ALTER TABLE public.backup_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own backup snapshots" ON public.backup_snapshots;
CREATE POLICY "Users read own backup snapshots"
  ON public.backup_snapshots
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users insert own backup snapshots" ON public.backup_snapshots;
CREATE POLICY "Users insert own backup snapshots"
  ON public.backup_snapshots
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users delete own backup snapshots" ON public.backup_snapshots;
CREATE POLICY "Users delete own backup snapshots"
  ON public.backup_snapshots
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 2. E2E envelope guard (SQLSTATE 23514). `IS TRUE` closes the CHECK/NULL gap:
--    a missing key yields NULL, which a plain CHECK would accept.
-- ---------------------------------------------------------------------------

ALTER TABLE public.backup_snapshots
  DROP CONSTRAINT IF EXISTS backup_snapshots_payload_e2e_v1_check;

ALTER TABLE public.backup_snapshots
  ADD CONSTRAINT backup_snapshots_payload_e2e_v1_check
  CHECK (
    (
      jsonb_typeof(payload) = 'object'
      AND (payload->>'v') = '1'
      AND (payload->>'alg') = 'AES-256-GCM'
      AND NULLIF(BTRIM(payload->>'vault_id'), '') IS NOT NULL
      AND (payload->>'rev') ~ '^[1-9][0-9]*$'
      AND (payload->>'consent_epoch') ~ '^[1-9][0-9]*$'
      AND NULLIF(BTRIM(payload->>'iv'), '') IS NOT NULL
      AND NULLIF(BTRIM(payload->>'ct'), '') IS NOT NULL
      AND jsonb_typeof(payload->'kdf') = 'object'
      AND (payload->'kdf'->>'alg') = 'PBKDF2-HMAC-SHA256'
      AND (payload->'kdf'->>'iter') ~ '^[0-9]{1,18}$'
      AND (payload->'kdf'->>'iter')::BIGINT >= 600000
      AND NULLIF(BTRIM(payload->'kdf'->>'salt'), '') IS NOT NULL
      AND jsonb_typeof(payload->'wrappedDek') = 'object'
      AND (payload->'wrappedDek'->>'alg') = 'AES-256-GCM'
      AND NULLIF(BTRIM(payload->'wrappedDek'->>'iv'), '') IS NOT NULL
      AND NULLIF(BTRIM(payload->'wrappedDek'->>'ct'), '') IS NOT NULL
      AND jsonb_typeof(payload->'wrappedDekRecovery') = 'object'
      AND (payload->'wrappedDekRecovery'->>'alg') = 'AES-256-GCM'
      AND (payload->'wrappedDekRecovery'->>'kdf') = 'HKDF-SHA256'
      AND NULLIF(BTRIM(payload->'wrappedDekRecovery'->>'salt'), '') IS NOT NULL
      AND NULLIF(BTRIM(payload->'wrappedDekRecovery'->>'iv'), '') IS NOT NULL
      AND NULLIF(BTRIM(payload->'wrappedDekRecovery'->>'ct'), '') IS NOT NULL
      AND NOT (
        payload ?| ARRAY[
          'shifts',
          'jobs',
          'customers',
          'projects',
          'payments',
          'goals',
          'orders',
          'settings',
          'timer'
        ]
      )
    ) IS TRUE
  );

-- ---------------------------------------------------------------------------
-- 3. Active Art. 9 consent & matching epoch (SQLSTATE 42501). Never echoes NEW.payload.
--    FOR UPDATE serializes with withdraw_cloud_consent() (no snapshot can survive a
--    concurrent withdrawal) and with parallel inserts (exact retention limit).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_backup_snapshots_consent()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status TEXT;
  v_epoch INTEGER;
BEGIN
  SELECT c.status, c.consent_epoch
    INTO v_status, v_epoch
    FROM public.user_cloud_consent AS c
   WHERE c.user_id = NEW.user_id
     FOR UPDATE;

  IF NOT FOUND OR v_status IS DISTINCT FROM 'granted' THEN
    RAISE EXCEPTION 'cloud consent revoked or missing' USING ERRCODE = '42501';
  END IF;

  IF NEW.consent_epoch IS DISTINCT FROM v_epoch::BIGINT
     OR NEW.payload->>'consent_epoch' IS DISTINCT FROM v_epoch::TEXT THEN
    RAISE EXCEPTION 'cloud consent epoch missing or stale' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_backup_snapshots_consent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_backup_snapshots_consent ON public.backup_snapshots;
CREATE TRIGGER trg_enforce_backup_snapshots_consent
  BEFORE INSERT OR UPDATE ON public.backup_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_backup_snapshots_consent();

-- ---------------------------------------------------------------------------
-- 4. Retention: MAX_SNAPSHOTS = 10 newest rows per user
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prune_backup_snapshots()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_max_snapshots CONSTANT INTEGER := 10;
BEGIN
  DELETE FROM public.backup_snapshots
   WHERE id IN (
     SELECT s.id
       FROM public.backup_snapshots AS s
      WHERE s.user_id = NEW.user_id
      ORDER BY s.created_at DESC, (s.id = NEW.id) DESC, s.id DESC
     OFFSET c_max_snapshots
   );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_backup_snapshots() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prune_backup_snapshots ON public.backup_snapshots;
CREATE TRIGGER trg_prune_backup_snapshots
  AFTER INSERT ON public.backup_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION public.prune_backup_snapshots();

-- ---------------------------------------------------------------------------
-- 5. Withdrawal deletes the backup AND its whole history in one transaction.
--    Signature and return type unchanged; `backups_deleted` still counts public.backups only.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.withdraw_cloud_consent()
RETURNS TABLE (
  status TEXT,
  consent_epoch INTEGER,
  withdrawn_at TIMESTAMPTZ,
  backups_deleted INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := now();
  v_deleted INTEGER := 0;
  v_epoch INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  UPDATE public.user_cloud_consent AS c
     SET status = 'withdrawn',
         consent_epoch = c.consent_epoch + 1,
         withdrawn_at = v_now,
         updated_at = v_now
   WHERE c.user_id = v_uid
   RETURNING c.consent_epoch INTO v_epoch;

  DELETE FROM public.backup_snapshots
   WHERE user_id = v_uid;

  DELETE FROM public.backups
   WHERE user_id = v_uid;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN QUERY
  SELECT 'withdrawn'::TEXT, COALESCE(v_epoch, 0), v_now, v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_cloud_consent() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_cloud_consent() TO authenticated;
