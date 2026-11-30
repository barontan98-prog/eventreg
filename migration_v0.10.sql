BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS allow_station_links boolean NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS public.eventreg_roles (
 id text PRIMARY KEY, name text NOT NULL, permissions text[] NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS public.eventreg_users (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 name text NOT NULL, username text NOT NULL UNIQUE CHECK(username=lower(username)),
 email text NOT NULL UNIQUE, role text NOT NULL,
 event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
 counter_id uuid REFERENCES public.registration_counters(id) ON DELETE SET NULL,
 usher_id uuid REFERENCES public.event_ushers(id) ON DELETE SET NULL,
 zone_id text NOT NULL DEFAULT '', active boolean NOT NULL DEFAULT true,
 expires_at timestamptz, must_change_password boolean NOT NULL DEFAULT true,
 session_after bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(role <> 'coordinator' OR (event_id IS NULL AND expires_at IS NULL))
);
CREATE TABLE IF NOT EXISTS public.eventreg_user_activity (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid,
 actor_name text NOT NULL, event_id uuid, action text NOT NULL,
 outcome text NOT NULL DEFAULT 'accepted', target_id uuid,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.eventreg_user_activity ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'accepted';
ALTER TABLE public.eventreg_user_activity ADD COLUMN IF NOT EXISTS target_id uuid;
ALTER TABLE public.eventreg_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eventreg_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eventreg_user_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.eventreg_roles,public.eventreg_users,public.eventreg_user_activity FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.eventreg_roles,public.eventreg_users,public.eventreg_user_activity TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.eventreg_user_activity_id_seq TO service_role;
-- Serialize coordinator changes; keep at least one active coordinator once bootstrapped.
CREATE OR REPLACE FUNCTION public.eventreg_keep_coordinator() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE removing boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(731010);
 IF TG_OP='DELETE' THEN removing:=true; ELSE removing:=NEW.role<>'coordinator' OR NOT NEW.active; END IF;
 IF OLD.role='coordinator' AND OLD.active AND removing THEN
  IF NOT EXISTS(SELECT 1 FROM public.eventreg_users WHERE id<>OLD.id AND role='coordinator' AND active) THEN
   RAISE EXCEPTION 'The last active Event Coordinator cannot be removed or disabled';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS eventreg_keep_coordinator ON public.eventreg_users;
CREATE TRIGGER eventreg_keep_coordinator BEFORE UPDATE OR DELETE ON public.eventreg_users FOR EACH ROW EXECUTE FUNCTION public.eventreg_keep_coordinator();
-- Single-use bootstrap, even if two requests arrive simultaneously.
CREATE OR REPLACE FUNCTION public.eventreg_bootstrap(profile jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(731010);
 IF EXISTS(SELECT 1 FROM public.eventreg_users WHERE role='coordinator') THEN RAISE EXCEPTION 'Coordinator setup already completed'; END IF;
 INSERT INTO public.eventreg_users(id,name,username,email,role,active,must_change_password)
 VALUES((profile->>'id')::uuid,profile->>'name',profile->>'username',profile->>'email','coordinator',true,false);
END; $$;
REVOKE EXECUTE ON FUNCTION public.eventreg_bootstrap(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.eventreg_bootstrap(jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION public.eventreg_keep_coordinator() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.seating_mark_scoped(eid uuid,gid uuid,marked boolean,zone text) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM events WHERE id=eid FOR UPDATE;
 UPDATE guests SET seated_at=CASE WHEN marked THEN coalesce(seated_at,now()) ELSE NULL END
 WHERE event_id=eid AND id=gid AND seating_target IS NOT NULL AND (zone='' OR seating_target=zone) AND (NOT marked OR arrived_at IS NOT NULL);
 IF NOT FOUND THEN RAISE EXCEPTION 'Guest must be checked in, allocated and within your assigned zone'; END IF;
END; $$;
REVOKE EXECUTE ON FUNCTION public.seating_mark_scoped(uuid,uuid,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.seating_mark_scoped(uuid,uuid,boolean,text) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
