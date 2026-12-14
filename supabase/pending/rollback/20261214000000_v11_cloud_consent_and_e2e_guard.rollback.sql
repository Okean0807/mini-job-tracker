-- ROLLBACK for 20261214000000_v11_cloud_consent_and_e2e_guard.sql (PENDING, not applied).
-- Apply only via a new forward migration file in supabase/migrations/ after review.
-- WARNING: Rolling back re-allows plaintext writes to public.backups and removes
-- server-side Art. 9 consent_epoch enforcement.

ALTER TABLE public.backups
  DROP CONSTRAINT IF EXISTS backups_payload_e2e_v1_check;

DROP TRIGGER IF EXISTS trg_enforce_backups_consent ON public.backups;
DROP FUNCTION IF EXISTS public.enforce_backups_consent();

DROP FUNCTION IF EXISTS public.withdraw_cloud_consent();
DROP FUNCTION IF EXISTS public.grant_cloud_consent(TEXT, TEXT, TEXT);

DROP POLICY IF EXISTS "Users read own cloud consent" ON public.user_cloud_consent;
DROP TABLE IF EXISTS public.user_cloud_consent;
