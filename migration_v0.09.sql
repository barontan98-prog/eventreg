begin;
alter table public.events add column if not exists seating_layout jsonb not null default '{}'::jsonb;
alter table public.guests add column if not exists seating_target text;
alter table public.guests add column if not exists seated_at timestamptz;
create index if not exists guest_seating_target on public.guests(event_id,seating_target);
create table if not exists public.event_ushers(id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id) on delete cascade,name text not null,credential_hash text not null,active boolean not null default true,entrance text default '');
alter table public.event_ushers enable row level security;
grant select,insert,update,delete on public.event_ushers to service_role;
create or replace function public.seating_save_layout(eid uuid, layout jsonb) returns void language plpgsql set search_path=public as $$
declare t jsonb; r record;
begin
 perform 1 from events where id=eid for update; if not found then raise exception 'Event not found'; end if;
 for r in select seating_target,count(*) as n from guests where event_id=eid and seating_target is not null group by seating_target loop
  select x into t from jsonb_array_elements(layout->'targets') x where x->>'id'=r.seating_target;
  if t is null or layout->>'mode'='free' or (t->>'blocked')::boolean or (t->>'capacity')::integer<r.n then raise exception 'Release existing allocations before removing, blocking or reducing a target'; end if;
  if coalesce(t->>'category','')<>'' and exists(select 1 from guests where event_id=eid and seating_target=r.seating_target and category<>t->>'category') then raise exception 'Existing allocation conflicts with category'; end if;
 end loop;
 update events set seating_layout=layout where id=eid;
 update guests g set seat=t->>'label' from jsonb_array_elements(layout->'targets') t where g.event_id=eid and g.seating_target=t->>'id';
end; $$;
create or replace function public.seating_assign(eid uuid, entries jsonb) returns void language plpgsql set search_path=public as $$
declare l jsonb; r jsonb; t jsonb; g guests; n integer;
begin
 select seating_layout into l from events where id=eid for update; if not found then raise exception 'Event not found'; end if;
 if jsonb_typeof(entries)<>'array' or jsonb_array_length(entries)>1000 then raise exception 'Invalid allocation batch'; end if;
 -- Release requested allocations first, permitting swaps in one atomic transaction.
 for r in select * from jsonb_array_elements(entries) loop
  update guests set seating_target=null,seated_at=null,seat='' where event_id=eid and id=(r->>'id')::uuid;
  if not found then raise exception 'Guest not found'; end if;
 end loop;
 for r in select * from jsonb_array_elements(entries) loop
  if coalesce(r->>'target','')='' then continue; end if;
  if l->>'mode'='free' then raise exception 'Seating is disabled'; end if;
  select * into g from guests where event_id=eid and id=(r->>'id')::uuid for update;
  select x into t from jsonb_array_elements(l->'targets') x where x->>'id'=r->>'target';
  if t is null or (t->>'blocked')::boolean then raise exception 'Seat or zone unavailable'; end if;
  if coalesce(t->>'category','')<>'' and t->>'category'<>g.category then raise exception 'Guest category not permitted'; end if;
  select count(*) into n from guests where event_id=eid and seating_target=t->>'id';
  if n>=(t->>'capacity')::integer then raise exception 'Seat or zone is full: %',t->>'label'; end if;
  update guests set seating_target=t->>'id',seat=t->>'label' where id=g.id;
 end loop;
end; $$;
create or replace function public.seating_mark(eid uuid,gid uuid,marked boolean) returns void language plpgsql set search_path=public as $$
begin
 perform 1 from events where id=eid for update;
 update guests set seated_at=case when marked then coalesce(seated_at,now()) else null end where event_id=eid and id=gid and seating_target is not null and (not marked or arrived_at is not null);
 if not found then raise exception 'Guest must be checked in and allocated before seating'; end if;
end; $$;
revoke all on function public.seating_save_layout(uuid,jsonb),public.seating_assign(uuid,jsonb),public.seating_mark(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.seating_save_layout(uuid,jsonb),public.seating_assign(uuid,jsonb),public.seating_mark(uuid,uuid,boolean) to service_role;
-- Preserve managed seating labels and clear seating status when attendance is undone.
create or replace function public.seating_guest_guard() returns trigger language plpgsql set search_path=public as $$
declare t jsonb;
begin
 if new.arrived_at is null then new.seated_at=null; end if;
 if new.seating_target is not null then
  select x into t from events e cross join lateral jsonb_array_elements(e.seating_layout->'targets') x where e.id=new.event_id and x->>'id'=new.seating_target;
  if t is null then raise exception 'Unknown seating target'; end if;
  if coalesce(t->>'category','')<>'' and t->>'category'<>new.category then raise exception 'Release seating allocation before changing category'; end if;
  new.seat=t->>'label';
 end if;
 return new;
end; $$;
drop trigger if exists seating_guest_guard on public.guests;
create trigger seating_guest_guard before update on public.guests for each row execute function public.seating_guest_guard();
commit;
notify pgrst, 'reload schema';
