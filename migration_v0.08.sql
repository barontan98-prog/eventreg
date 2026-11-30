BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS sitrep_settings jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMIT;
NOTIFY pgrst, 'reload schema';
