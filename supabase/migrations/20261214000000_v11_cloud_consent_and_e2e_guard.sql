-- PENDING (NOT applied): v1.1 Art. 9 DSGVO cloud consent & E2E envelope guard (T-44).
-- Do NOT place in supabase/migrations/ until isolated PostgreSQL tests, Preview rollout,
-- and owner approval are completed (see docs/security/V1_1_CLOUD_E2E_SPEC.md §3.3).

-- ---------------------------------------------------------------------------
-- 1. Art. 9 DSGVO consent table, RLS, and SECURITY DEFINER RPCs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_cloud_consent (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('granted', 'withdrawn')),
  consent_epoch INTEGER NOT NULL DEFAULT 1 CHECK (consent_epoch >= 1),
  policy_version TEXT NOT NULL,
  policy_text_sha256 TEXT NOT NULL CHECK (policy_text_sha256 ~ '^[0-9a-f]{64}$'),
  locale TEXT NOT NULL CHECK (locale IN ('de', 'en', 'ru', 'tr', 'pl')),
  granted_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON public.user_cloud_consent FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_cloud_consent TO authenticated;
GRANT ALL ON public.user_cloud_consent TO service_role;

ALTER TABLE public.user_cloud_consent ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own cloud consent" ON public.user_cloud_consent;
CREATE POLICY "Users read own cloud consent"
  ON public.user_cloud_consent
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.grant_cloud_consent(
  p_policy_version TEXT,
  p_policy_text_sha256 TEXT,
  p_locale TEXT
)
RETURNS TABLE (
  status TEXT,
  consent_epoch INTEGER,
  granted_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  IF p_policy_version IS NULL OR BTRIM(p_policy_version) = '' THEN
    RAISE EXCEPTION 'invalid policy_version' USING ERRCODE = '22023';
  END IF;

  IF p_policy_text_sha256 IS NULL OR p_policy_text_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid policy_text_sha256' USING ERRCODE = '22023';
  END IF;

  IF p_locale IS NULL OR p_locale NOT IN ('de', 'en', 'ru', 'tr', 'pl') THEN
    RAISE EXCEPTION 'invalid locale' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  INSERT INTO public.user_cloud_consent AS c (
    user_id,
    status,
    consent_epoch,
    policy_version,
    policy_text_sha256,
    locale,
    granted_at,
    withdrawn_at,
    updated_at
  )
  VALUES (
    v_uid,
    'granted',
    1,
    BTRIM(p_policy_version),
    p_policy_text_sha256,
    p_locale,
    v_now,
    NULL,
    v_now
  )
  ON CONFLICT (user_id) DO UPDATE
    SET status = 'granted',
        consent_epoch = CASE
          WHEN c.status = 'withdrawn' THEN c.consent_epoch + 1
          ELSE c.consent_epoch
        END,
        policy_version = EXCLUDED.policy_version,
        policy_text_sha256 = EXCLUDED.policy_text_sha256,
        locale = EXCLUDED.locale,
        granted_at = v_now,
        withdrawn_at = NULL,
        updated_at = v_now
  RETURNING c.status, c.consent_epoch, c.granted_at;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_cloud_consent(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.grant_cloud_consent(TEXT, TEXT, TEXT) TO authenticated;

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

  DELETE FROM public.backups
   WHERE user_id = v_uid;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN QUERY
  SELECT 'withdrawn'::TEXT, COALESCE(v_epoch, 0), v_now, v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_cloud_consent() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_cloud_consent() TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Trigger enforcing active consent & matching consent_epoch on public.backups
--    Maps violations to SQLSTATE 42501 -> cloud-cas.ts returns { kind: "forbidden" }
--    without modifying cloud-cas.ts. Never logs or echoes NEW.payload.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_backups_consent()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_consent_status TEXT;
  v_consent_epoch INTEGER;
  v_payload_epoch_text TEXT;
  v_payload_epoch INTEGER;
BEGIN
  SELECT c.status, c.consent_epoch
    INTO v_consent_status, v_consent_epoch
    FROM public.user_cloud_consent AS c
   WHERE c.user_id = NEW.user_id;

  IF NOT FOUND OR v_consent_status IS DISTINCT FROM 'granted' THEN
    RAISE EXCEPTION 'cloud consent revoked or missing' USING ERRCODE = '42501';
  END IF;

  v_payload_epoch_text := NEW.payload->>'consent_epoch';
  IF v_payload_epoch_text IS NULL OR v_payload_epoch_text !~ '^[1-9][0-9]*$' THEN
    RAISE EXCEPTION 'cloud consent epoch missing or invalid' USING ERRCODE = '42501';
  END IF;

  v_payload_epoch := v_payload_epoch_text::INTEGER;
  IF v_payload_epoch IS DISTINCT FROM v_consent_epoch THEN
    RAISE EXCEPTION 'cloud consent epoch stale' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_backups_consent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_backups_consent ON public.backups;
CREATE TRIGGER trg_enforce_backups_consent
  BEFORE INSERT OR UPDATE ON public.backups
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_backups_consent();

-- ---------------------------------------------------------------------------
-- 3. CHECK constraint rejecting plaintext writes on public.backups.payload
--    Added as NOT VALID for safe rollout over any pre-v1.0 rows; all new
--    INSERT/UPDATE statements are strictly validated immediately (SQLSTATE 23514).
-- ---------------------------------------------------------------------------

ALTER TABLE public.backups
  DROP CONSTRAINT IF EXISTS backups_payload_e2e_v1_check;

ALTER TABLE public.backups
  ADD CONSTRAINT backups_payload_e2e_v1_check
  CHECK (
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
    AND (payload->'kdf'->>'iter') ~ '^[0-9]+$'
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
  ) NOT VALID;
