BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS workspace_config jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMIT;
NOTIFY pgrst,'reload schema';
