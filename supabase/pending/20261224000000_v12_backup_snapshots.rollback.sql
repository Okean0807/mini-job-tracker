-- ROLLBACK for 20261224000000_v12_backup_snapshots.sql.
-- Apply only via a new forward migration file in supabase/migrations/ after review.
-- WARNING: permanently deletes the encrypted backup history of all users.
-- Deploy an app / delete-account version that no longer uses public.backup_snapshots first.

-- withdraw_cloud_consent(): body of 20261214000000 (public.backups only).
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

DROP TABLE IF EXISTS public.backup_snapshots;
DROP FUNCTION IF EXISTS public.prune_backup_snapshots();
DROP FUNCTION IF EXISTS public.enforce_backup_snapshots_consent();
