BEGIN;
-- Existing installations: set eventreg.initial_super_admin to the chosen active
-- coordinator username in this transaction BEFORE running the migration body.
-- Fresh installations have no existing coordinator accounts and need no setting.
CREATE TABLE IF NOT EXISTS public.eventreg_coordinator_events (
 user_id uuid NOT NULL REFERENCES public.eventreg_users(id) ON DELETE CASCADE,
 event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
 PRIMARY KEY (user_id,event_id)
);
CREATE INDEX IF NOT EXISTS eventreg_coordinator_events_event_idx ON public.eventreg_coordinator_events(event_id);
ALTER TABLE public.eventreg_coordinator_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.eventreg_coordinator_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.eventreg_coordinator_events TO service_role;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS created_by_coordinator uuid REFERENCES public.eventreg_users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS events_creator_coordinator_idx ON public.events(created_by_coordinator);
-- Automatically grant access to a newly created event in the same transaction.
CREATE OR REPLACE FUNCTION public.eventreg_grant_created_event() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.created_by_coordinator IS NOT NULL THEN
  PERFORM 1 FROM public.eventreg_users WHERE id=NEW.created_by_coordinator AND role='coordinator' AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid event creator'; END IF;
  INSERT INTO public.eventreg_coordinator_events(user_id,event_id) VALUES(NEW.created_by_coordinator,NEW.id);
 END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS eventreg_grant_created_event ON public.events;
CREATE TRIGGER eventreg_grant_created_event AFTER INSERT ON public.events FOR EACH ROW EXECUTE FUNCTION public.eventreg_grant_created_event();
REVOKE ALL ON FUNCTION public.eventreg_grant_created_event() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.eventreg_assign_coordinator_events(uid uuid,eids uuid[]) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.eventreg_users WHERE id=uid AND role='coordinator' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Select an Event Coordinator'; END IF;
 IF eids IS NULL OR EXISTS(SELECT 1 FROM unnest(eids) v WHERE v IS NULL OR NOT EXISTS(SELECT 1 FROM public.events e WHERE e.id=v)) THEN RAISE EXCEPTION 'Invalid event assignment'; END IF;
 DELETE FROM public.eventreg_coordinator_events WHERE user_id=uid AND NOT(event_id=ANY(eids));
 INSERT INTO public.eventreg_coordinator_events(user_id,event_id)
 SELECT uid,v FROM unnest(eids) v ON CONFLICT DO NOTHING;
END; $$;
REVOKE ALL ON FUNCTION public.eventreg_assign_coordinator_events(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.eventreg_assign_coordinator_events(uuid,uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.eventreg_clear_coordinator_events() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF OLD.role='coordinator' AND NEW.role<>'coordinator' THEN
  DELETE FROM public.eventreg_coordinator_events WHERE user_id=NEW.id;
 END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS eventreg_clear_coordinator_events ON public.eventreg_users;
CREATE TRIGGER eventreg_clear_coordinator_events AFTER UPDATE OF role ON public.eventreg_users FOR EACH ROW EXECUTE FUNCTION public.eventreg_clear_coordinator_events();
REVOKE ALL ON FUNCTION public.eventreg_clear_coordinator_events() FROM PUBLIC,anon,authenticated;

-- Guard both privileged roles against individual station assignments.
ALTER TABLE public.eventreg_users DROP CONSTRAINT IF EXISTS eventreg_users_manager_scope;
ALTER TABLE public.eventreg_users ADD CONSTRAINT eventreg_users_manager_scope CHECK
 (role NOT IN ('coordinator','super_admin') OR (event_id IS NULL AND expires_at IS NULL AND counter_id IS NULL AND usher_id IS NULL));

-- Replace the old last-coordinator guard before promoting the approved account.
CREATE OR REPLACE FUNCTION public.eventreg_keep_coordinator() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE removing boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(731010);
 IF TG_OP='DELETE' THEN removing:=true; ELSE removing:=NEW.role<>'super_admin' OR NOT NEW.active; END IF;
 IF OLD.role='super_admin' AND OLD.active AND removing THEN
  IF NOT EXISTS(SELECT 1 FROM public.eventreg_users WHERE id<>OLD.id AND role='super_admin' AND active) THEN
   RAISE EXCEPTION 'The last active Super Admin cannot be removed or disabled';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END; $$;
DO $$
DECLARE chosen text:=current_setting('eventreg.initial_super_admin',true);
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.eventreg_users WHERE role='super_admin' AND active)
    AND EXISTS(SELECT 1 FROM public.eventreg_users WHERE role='coordinator') THEN
  IF chosen IS NULL OR NOT EXISTS(SELECT 1 FROM public.eventreg_users WHERE username=chosen AND role='coordinator' AND active) THEN
   RAISE EXCEPTION 'Specify an active existing coordinator as eventreg.initial_super_admin before upgrading';
  END IF;
  UPDATE public.eventreg_users SET role='super_admin',session_after=extract(epoch FROM clock_timestamp())::bigint
    WHERE username=chosen AND role='coordinator' AND active;
 END IF;
END; $$;
CREATE OR REPLACE FUNCTION public.eventreg_bootstrap(profile jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(731010);
 IF EXISTS(SELECT 1 FROM public.eventreg_users WHERE role IN ('coordinator','super_admin')) THEN RAISE EXCEPTION 'Super Admin setup already completed'; END IF;
 INSERT INTO public.eventreg_users(id,name,username,email,role,active,must_change_password)
 VALUES((profile->>'id')::uuid,profile->>'name',profile->>'username',profile->>'email','super_admin',true,false);
END; $$;
REVOKE EXECUTE ON FUNCTION public.eventreg_bootstrap(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.eventreg_bootstrap(jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION public.eventreg_keep_coordinator() FROM PUBLIC,anon,authenticated;
COMMIT;
NOTIFY pgrst,'reload schema';
