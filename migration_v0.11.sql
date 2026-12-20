BEGIN;
ALTER TABLE public.trainees ADD COLUMN IF NOT EXISTS arrived_at timestamptz, ADD COLUMN IF NOT EXISTS counter text, ADD COLUMN IF NOT EXISTS counter_id uuid REFERENCES public.registration_counters(id) ON DELETE SET NULL;
ALTER TABLE public.guests ADD COLUMN IF NOT EXISTS attendance_phone text DEFAULT '', ADD COLUMN IF NOT EXISTS attendance_designation text DEFAULT '';
ALTER TABLE public.attendance_log ADD COLUMN IF NOT EXISTS trainee_id uuid REFERENCES public.trainees(id) ON DELETE SET NULL;
CREATE OR REPLACE FUNCTION public.attendance_trainee_mark(eid uuid,tid uuid,cid uuid,secret_hash text,station text,category text,undo boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE c registration_counters; t trainees; outcome text; prior uuid;
BEGIN
 IF cid IS NOT NULL THEN
  SELECT * INTO c FROM registration_counters WHERE id=cid AND event_id=eid AND credential_hash=secret_hash AND NOT archived FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','denied'); END IF;
  IF c.status<>'Open' THEN RETURN jsonb_build_object('status','closed'); END IF;
  IF cardinality(c.categories)>0 AND NOT(category=ANY(c.categories)) THEN RETURN jsonb_build_object('status','wrong_category'); END IF;
  station:=c.name;
 END IF;
 SELECT * INTO t FROM trainees WHERE id=tid AND event_id=eid FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid'); END IF;
 prior:=t.counter_id;
 IF undo THEN
  IF t.arrived_at IS NULL THEN RETURN jsonb_build_object('status','duplicate'); END IF;
  UPDATE trainees SET arrived_at=NULL,counter=NULL,counter_id=NULL WHERE id=tid RETURNING * INTO t;
  outcome:='undo';
 ELSIF t.arrived_at IS NULL THEN
  UPDATE trainees SET arrived_at=now(),counter=station,counter_id=cid WHERE id=tid RETURNING * INTO t;
  outcome:='success';
 ELSE outcome:='duplicate'; END IF;
 INSERT INTO attendance_log(event_id,trainee_id,action,counter,counter_id) VALUES(eid,tid,outcome,station,CASE WHEN undo THEN prior ELSE cid END);
 RETURN jsonb_build_object('status',outcome,'trainee',to_jsonb(t)-'code');
END; $$;
CREATE OR REPLACE FUNCTION public.attendance_walkin(eid uuid,cid uuid,secret_hash text,station text,inviter uuid,entry jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE c registration_counters; g guests;
BEGIN
 IF cid IS NOT NULL THEN
  SELECT * INTO c FROM registration_counters WHERE id=cid AND event_id=eid AND credential_hash=secret_hash AND NOT archived FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','denied'); END IF;
  IF c.status<>'Open' THEN RETURN jsonb_build_object('status','closed'); END IF;
  IF cardinality(c.categories)>0 AND NOT((entry->>'category')=ANY(c.categories)) THEN RETURN jsonb_build_object('status','wrong_category'); END IF;
  station:=c.name;
 END IF;
 g:=save_admin_guest(eid,NULL,inviter,entry);
 UPDATE guests SET source='walkin',attendance_phone=coalesce(entry->>'attendance_phone',''),attendance_designation=coalesce(entry->>'attendance_designation',''),arrived_at=now(),counter=station,counter_id=cid,arrival_method='Manual' WHERE id=g.id RETURNING * INTO g;
 INSERT INTO attendance_log(event_id,guest_id,action,counter,counter_id) VALUES(eid,g.id,'success',station,cid);
 RETURN jsonb_build_object('status','success','guest',to_jsonb(g)-'token');
END; $$;
REVOKE EXECUTE ON FUNCTION public.attendance_trainee_mark(uuid,uuid,uuid,text,text,text,boolean),public.attendance_walkin(uuid,uuid,text,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_trainee_mark(uuid,uuid,uuid,text,text,text,boolean),public.attendance_walkin(uuid,uuid,text,text,uuid,jsonb) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
