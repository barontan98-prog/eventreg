BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS attendance_fields jsonb NOT NULL DEFAULT '{}';
ALTER TABLE public.guests ADD COLUMN IF NOT EXISTS arrival_method text;
CREATE OR REPLACE FUNCTION public.attendance_checkin(eid uuid,tok uuid,station text,method text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE g public.guests; outcome text;
BEGIN
 IF method NOT IN ('QR','Manual') THEN RAISE EXCEPTION 'Invalid method'; END IF;
 SELECT * INTO g FROM public.guests WHERE event_id=eid AND token=tok FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid'); END IF;
 IF g.arrived_at IS NULL THEN
 UPDATE public.guests SET arrived_at=now(),counter=station,arrival_method=method WHERE id=g.id RETURNING * INTO g;
 outcome:='success'; ELSE outcome:='duplicate'; END IF;
 INSERT INTO public.attendance_log(event_id,guest_id,action,counter) VALUES(eid,g.id,outcome,station);
 RETURN jsonb_build_object('status',outcome,'guest',to_jsonb(g)-'token');
END; $$;
CREATE OR REPLACE FUNCTION public.attendance_undo(eid uuid,gid uuid,station text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 UPDATE public.guests SET arrived_at=NULL,counter=NULL,arrival_method=NULL WHERE event_id=eid AND id=gid AND arrived_at IS NOT NULL;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.attendance_log(event_id,guest_id,action,counter) VALUES(eid,gid,'undo',station);
 RETURN true;
END; $$;
REVOKE EXECUTE ON FUNCTION public.attendance_checkin(uuid,uuid,text,text),public.attendance_undo(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_checkin(uuid,uuid,text,text),public.attendance_undo(uuid,uuid,text) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
