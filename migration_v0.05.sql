begin;
alter table public.events add column if not exists roster_fields jsonb not null default '[]';
alter table public.trainees add column if not exists details jsonb not null default '{}';
create or replace function public.guard_roster_quota() returns trigger language plpgsql set search_path=public as $$
declare q integer; n integer;
begin
 select quota into q from events where id=new.event_id;
 select count(*) into n from guests where event_id=new.event_id and trainee_id=new.id;
 if coalesce(new.quota,q)<n then raise exception 'Allocation cannot be below registered guests'; end if;
 return new;
end; $$;
drop trigger if exists guard_roster_quota on public.trainees;
create trigger guard_roster_quota before update of quota on public.trainees for each row execute function public.guard_roster_quota();
create or replace function public.guard_default_quota() returns trigger language plpgsql set search_path=public as $$
begin
 if new.quota is distinct from old.quota and exists(select 1 from trainees t where t.event_id=new.id and t.quota is null and (select count(*) from guests g where g.event_id=new.id and g.trainee_id=t.id)>new.quota) then raise exception 'Default allocation is below existing registrations'; end if;
 return new;
end; $$;
drop trigger if exists guard_default_quota on public.events;
create trigger guard_default_quota before update of quota on public.events for each row execute function public.guard_default_quota();
commit;
