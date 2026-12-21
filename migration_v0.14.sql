-- Atomic, quota-checked Excel guest import, including optional inviter links.
BEGIN;
CREATE OR REPLACE FUNCTION public.import_event_guests_v014(eid uuid, entries jsonb)
RETURNS SETOF public.guests LANGUAGE plpgsql SET search_path=public AS $$
DECLARE e events; t trainees; item jsonb; inv uuid; n integer; incoming integer;
BEGIN
  IF jsonb_typeof(entries) IS DISTINCT FROM 'array' OR jsonb_array_length(entries) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Import 1–500 guests';
  END IF;
  SELECT * INTO e FROM events WHERE id=eid FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid event'; END IF;
  -- Lock inviters in a stable order, shared with the other registration paths.
  FOR inv IN SELECT DISTINCT nullif(x->>'trainee_id','')::uuid FROM jsonb_array_elements(entries) x WHERE nullif(x->>'trainee_id','') IS NOT NULL ORDER BY 1 LOOP
    SELECT * INTO t FROM trainees WHERE id=inv AND event_id=eid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Inviter belongs to another event or was removed'; END IF;
    SELECT count(*) INTO n FROM guests WHERE event_id=eid AND trainee_id=inv;
    SELECT count(*) INTO incoming FROM jsonb_array_elements(entries) x WHERE nullif(x->>'trainee_id','')::uuid=inv;
    IF n+incoming>coalesce(t.quota,e.quota) THEN RAISE EXCEPTION 'Guest allocation exceeded for %',t.name; END IF;
  END LOOP;
  FOR item IN SELECT * FROM jsonb_array_elements(entries) LOOP
    IF nullif(trim(item->>'name'),'') IS NULL OR NOT coalesce(item->>'category'=ANY(e.categories),false) THEN
      RAISE EXCEPTION 'Invalid guest name or category';
    END IF;
  END LOOP;
  RETURN QUERY INSERT INTO guests(event_id,name,category,organisation,seat,details,trainee_id,source,attendance_phone)
    SELECT eid,trim(x->>'name'),x->>'category',coalesce(x->>'organisation',''),coalesce(x->>'seat',''),coalesce(x->'details','{}'::jsonb),
      nullif(x->>'trainee_id','')::uuid,'import',coalesce(x->>'attendance_phone','')
    FROM jsonb_array_elements(entries) x RETURNING *;
END $$;
REVOKE EXECUTE ON FUNCTION public.import_event_guests_v014(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.import_event_guests_v014(uuid,jsonb) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
