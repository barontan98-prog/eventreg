BEGIN;
CREATE TABLE IF NOT EXISTS public.registration_counters (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
 name text NOT NULL, personnel text NOT NULL DEFAULT '', categories text[] NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'Closed' CHECK(status IN ('Open','Temporarily Closed','Closed')),
 credential_hash text NOT NULL, last_seen timestamptz, archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.registration_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registration_counters FROM anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.registration_counters TO service_role;
ALTER TABLE public.guests ADD COLUMN IF NOT EXISTS counter_id uuid REFERENCES public.registration_counters(id) ON DELETE SET NULL;
ALTER TABLE public.attendance_log ADD COLUMN IF NOT EXISTS counter_id uuid REFERENCES public.registration_counters(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS counter_event_idx ON public.registration_counters(event_id);
CREATE INDEX IF NOT EXISTS guest_counter_idx ON public.guests(counter_id);
CREATE OR REPLACE FUNCTION public.counter_checkin(eid uuid,cid uuid,secret_hash text,tok uuid,method text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE c public.registration_counters; g public.guests; outcome text;
BEGIN
 IF method NOT IN ('QR','Manual') THEN RAISE EXCEPTION 'Invalid method'; END IF;
 SELECT * INTO c FROM public.registration_counters WHERE id=cid AND event_id=eid AND credential_hash=secret_hash AND NOT archived FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','denied'); END IF;
 IF c.status<>'Open' THEN RETURN jsonb_build_object('status','closed'); END IF;
 SELECT * INTO g FROM public.guests WHERE event_id=eid AND token=tok FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid'); END IF;
 IF cardinality(c.categories)>0 AND NOT(g.category=ANY(c.categories)) THEN RETURN jsonb_build_object('status','wrong_category'); END IF;
 IF g.arrived_at IS NULL THEN
 UPDATE public.guests SET arrived_at=now(),counter=c.name,counter_id=c.id,arrival_method=method WHERE id=g.id RETURNING * INTO g;
 outcome:='success'; ELSE outcome:='duplicate'; END IF;
 INSERT INTO public.attendance_log(event_id,guest_id,action,counter,counter_id) VALUES(eid,g.id,outcome,c.name,c.id);
 UPDATE public.registration_counters SET last_seen=now() WHERE id=c.id;
 RETURN jsonb_build_object('status',outcome,'guest',to_jsonb(g)-'token');
END; $$;
CREATE OR REPLACE FUNCTION public.attendance_undo(eid uuid,gid uuid,station text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE prior uuid;
BEGIN
 SELECT counter_id INTO prior FROM public.guests WHERE event_id=eid AND id=gid AND arrived_at IS NOT NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.guests SET arrived_at=NULL,counter=NULL,counter_id=NULL,arrival_method=NULL WHERE event_id=eid AND id=gid;
 INSERT INTO public.attendance_log(event_id,guest_id,action,counter,counter_id) VALUES(eid,gid,'undo',station,prior);
 RETURN true;
END; $$;
REVOKE EXECUTE ON FUNCTION public.counter_checkin(uuid,uuid,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.counter_checkin(uuid,uuid,text,uuid,text) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
