-- Keep large workspace/queue-card comparisons in the POST body, not a URL.
-- Only the trusted server may invoke this atomic compare-and-save.
create or replace function public.eventreg_save_workspace(
 eid uuid, expected_config jsonb, expected_sitrep jsonb, patch jsonb
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 current_event public.events%rowtype;
 incoming public.events%rowtype;
 result public.events%rowtype;
begin
 select * into current_event from public.events where id=eid for update;
 if not found or current_event.workspace_config is distinct from expected_config
 or current_event.sitrep_settings is distinct from expected_sitrep then
  return null;
 end if;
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
revoke execute on function public.eventreg_save_workspace(uuid,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.eventreg_save_workspace(uuid,jsonb,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
