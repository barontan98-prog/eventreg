-- Save award catalog and scoped nominal-roll assignments as one transaction.
create or replace function public.eventreg_save_award_workspace(
 eid uuid, expected_config jsonb, expected_sitrep jsonb, patch jsonb, roster jsonb
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 current_event public.events%rowtype;
 incoming public.events%rowtype;
 result public.events%rowtype;
begin
 select * into current_event from public.events where id=eid for update;
 if not found then raise exception 'Event not found'; end if;
 if current_event.workspace_config is distinct from expected_config or current_event.sitrep_settings is distinct from expected_sitrep then
  raise exception 'Workspace changed during editing. Refresh and try again.';
 end if;
 -- Event lock also prevents new FK-linked attendee inserts until commit.
 perform id from public.trainees where event_id=eid order by id for update;
 if (select count(*) from public.trainees where event_id=eid) <> jsonb_array_length(roster)
 or exists (
  select 1 from public.trainees t left join jsonb_array_elements(roster) r on (r->>'id')::uuid=t.id
  where t.event_id=eid and (r is null or coalesce(t.details,'null'::jsonb) is distinct from r->'before')
 ) then raise exception 'Nominal roll changed during editing. Refresh and try again.'; end if;
 update public.trainees t set details=r->'after'
 from jsonb_array_elements(roster) r
 where t.event_id=eid and t.id=(r->>'id')::uuid and (r->>'changed')::boolean;
 incoming:=jsonb_populate_record(current_event,patch);
 update public.events set workspace_config=incoming.workspace_config,
   inviter_label=incoming.inviter_label, attendance_config=incoming.attendance_config,
   categories=incoming.categories, sitrep_settings=incoming.sitrep_settings,
   roster_fields=incoming.roster_fields, invited_category=incoming.invited_category,
   self_category=incoming.self_category
 where id=eid returning * into result;
 return to_jsonb(result);
end;
$$;
revoke execute on function public.eventreg_save_award_workspace(uuid,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.eventreg_save_award_workspace(uuid,jsonb,jsonb,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
