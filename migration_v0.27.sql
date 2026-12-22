BEGIN;
ALTER TABLE public.registration_counters ADD COLUMN IF NOT EXISTS login_mode text NOT NULL DEFAULT 'generic' CHECK (login_mode IN ('generic','named'));
-- Existing IC stations must use individually assigned Registration IC accounts.
UPDATE public.registration_counters
SET login_mode='named',credential_hash=replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''),last_seen=NULL
WHERE login_mode='generic' AND name ~* '^\s*registration\s+ic(\s+[0-9]+)?\s*$';
UPDATE public.eventreg_users u SET active=false,session_after=extract(epoch FROM clock_timestamp())::bigint+1
FROM public.registration_counters c WHERE u.counter_id=c.id AND u.managed_counter AND c.login_mode='named' AND u.active;
COMMIT;
