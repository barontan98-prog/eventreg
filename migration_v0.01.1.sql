-- Run once on existing EventReg database; safe to rerun. Keeps all existing records.
begin;
alter table public.events add column if not exists inviter_label text not null default 'Trainee';
alter table public.events add column if not exists organisation_mode text not null default 'optional';
alter table public.events add column if not exists invited_category text;
alter table public.events add column if not exists self_category text;
create table if not exists public.ticket_templates(event_id uuid primary key references public.events(id) on delete cascade, config jsonb not null default '{}');
alter table public.ticket_templates enable row level security;
grant usage on schema public to service_role;
grant select,insert,update,delete on public.events,public.guests,public.trainees,public.attendance_log,public.ticket_templates to service_role;
grant usage,select on sequence public.attendance_log_id_seq to service_role;
create or replace function public.register_invited_guests(eid uuid, inviter uuid, entries jsonb, form_kind text) returns setof public.guests language plpgsql set search_path=public as $$
declare t trainees; e events; n integer; cat text;
begin
 select * into e from events where id=eid for share;
 if not found then raise exception 'Invalid event'; end if;
 if form_kind not in ('guest','trainee') then raise exception 'Invalid form'; end if;
 if (form_kind='guest' and not e.public_open) or (form_kind='trainee' and not e.trainee_open) then raise exception 'Registration closed'; end if;
 select * into t from trainees where event_id=eid and id=inviter for update;
 if not found then raise exception 'Invalid inviter'; end if;
 select count(*) into n from guests where event_id=eid and trainee_id=t.id;
 if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries)<1 or n+jsonb_array_length(entries)>coalesce(t.quota,e.quota) then raise exception 'Guest allocation exceeded'; end if;
 cat := case when form_kind='guest' then e.self_category else e.invited_category end;
 if cat is null or not(cat=any(e.categories)) then
   cat:=case when form_kind='guest' and 'General'=any(e.categories) then 'General' when form_kind='trainee' and 'Trainee Guest'=any(e.categories) then 'Trainee Guest' else e.categories[1] end;
 end if;
 if cat is null then raise exception 'No guest category configured'; end if;
 if exists(select 1 from jsonb_array_elements(entries) x where nullif(trim(x->>'name'),'') is null) then raise exception 'Guest name required'; end if;
 return query insert into guests(event_id,name,category,organisation,details,trainee_id,source) select eid,trim(x->>'name'),cat,coalesce(x->>'organisation',''),coalesce(x->'details','{}'),t.id,form_kind from jsonb_array_elements(entries) x returning *;
end; $$;
revoke execute on function public.register_invited_guests(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.register_invited_guests(uuid,uuid,jsonb,text) to service_role;
commit;
