BEGIN;
ALTER TABLE public.eventreg_users ADD COLUMN IF NOT EXISTS managed_counter boolean NOT NULL DEFAULT false;
ALTER TABLE public.eventreg_users ADD COLUMN IF NOT EXISTS counter_password_ciphertext text;
CREATE UNIQUE INDEX IF NOT EXISTS eventreg_one_managed_counter_account ON public.eventreg_users(counter_id) WHERE managed_counter AND counter_id IS NOT NULL;
-- Existing account table is service-role only. No client or anonymous reads.
ALTER TABLE public.eventreg_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.eventreg_users FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.eventreg_users TO service_role;
COMMIT;
