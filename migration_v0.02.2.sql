begin;
create or replace function public.delete_event_permanently(eid uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  perform 1 from public.events where id=eid for update;
  if not found then raise exception 'Event not found'; end if;
  -- Remove guest references before cascading to inviters (ON DELETE RESTRICT).
  delete from public.guests where event_id=eid;
  delete from public.events where id=eid;
end;
$$;
revoke all on function public.delete_event_permanently(uuid) from public, anon, authenticated;
grant execute on function public.delete_event_permanently(uuid) to service_role;
commit;
