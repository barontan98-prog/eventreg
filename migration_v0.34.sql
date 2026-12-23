-- Extend the existing atomic workspace save to include guest nominal rolls.
create or replace function public.eventreg_save_lists(
 eid uuid, expected_config jsonb, expected_sitrep jsonb, patch jsonb,
 roster jsonb, guest_rows jsonb
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare saved jsonb;
begin
 saved:=public.eventreg_save_award_workspace(eid,expected_config,expected_sitrep,patch,roster);
 perform id from public.guests where event_id=eid order by id for update;
 if (select count(*) from public.guests where event_id=eid) is distinct from jsonb_array_length(guest_rows)
 or exists (
  select 1 from public.guests g left join jsonb_array_elements(guest_rows) r on (r->>'id')::uuid=g.id
  where g.event_id=eid and (r is null or coalesce(g.details,'null'::jsonb) is distinct from r->'before')
 ) then raise exception 'Guest roll changed. Refresh and try again.'; end if;
 update public.guests g set details=r->'after' from jsonb_array_elements(guest_rows) r
 where g.event_id=eid and g.id=(r->>'id')::uuid and (r->>'changed')::boolean;
 return saved;
end;
$$;
revoke execute on function public.eventreg_save_lists(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.eventreg_save_lists(uuid,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
