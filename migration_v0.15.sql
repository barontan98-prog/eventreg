-- Spreadsheet optimistic concurrency. Only registry data changes advance revision;
-- attendance/check-in updates remain independent.
begin;
alter table public.guests add column if not exists grid_revision bigint not null default 0;
alter table public.trainees add column if not exists grid_revision bigint not null default 0;
create or replace function public.eventreg_grid_revision() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if tg_table_name='guests' then
  if (new.name,new.category,new.organisation,new.seat,new.details,new.trainee_id,new.attendance_phone,new.attendance_designation,new.seating_target) is distinct from (old.name,old.category,old.organisation,old.seat,old.details,old.trainee_id,old.attendance_phone,old.attendance_designation,old.seating_target) then new.grid_revision:=old.grid_revision+1; else new.grid_revision:=old.grid_revision; end if;
 else
  if (new.name,new.quota,new.artwork_number,new.details) is distinct from (old.name,old.quota,old.artwork_number,old.details) then new.grid_revision:=old.grid_revision+1; else new.grid_revision:=old.grid_revision; end if;
 end if;
 return new;
end; $$;
create or replace trigger eventreg_grid_revision before update on public.guests for each row execute function public.eventreg_grid_revision();
create or replace trigger eventreg_grid_revision before update on public.trainees for each row execute function public.eventreg_grid_revision();
revoke execute on function public.eventreg_grid_revision() from public,anon,authenticated;
grant execute on function public.eventreg_grid_revision() to service_role;
create or replace function public.save_grid_guest(eid uuid,gid uuid,inviter uuid,entry jsonb,expected_revision bigint) returns public.guests language plpgsql security invoker set search_path=public,pg_temp as $$
declare actual bigint; g public.guests;
begin
 -- Match lock order of save_admin_guest and preserve its atomic quota logic.
 perform 1 from public.events where id=eid for share;
 if not found then raise exception 'Invalid event'; end if;
 select grid_revision into actual from public.guests where id=gid and event_id=eid for update;
 if not found or actual is distinct from expected_revision then raise exception 'Registry conflict: guest was changed or deleted. Refresh and review your draft.'; end if;
 select * into g from public.save_admin_guest(eid,gid,inviter,entry);
 return g;
end; $$;
revoke execute on function public.save_grid_guest(uuid,uuid,uuid,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.save_grid_guest(uuid,uuid,uuid,jsonb,bigint) to service_role;
commit;
