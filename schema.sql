create extension if not exists pgcrypto;
create table if not exists events (id uuid primary key default gen_random_uuid(), name text not null, venue text default '', event_date text default '', categories text[] not null default array['General','VIP','Awardee','Trainee Guest'], fields jsonb not null default '[]', quota integer not null default 2 check(quota between 0 and 100), public_open boolean default true, trainee_open boolean default true, created_at timestamptz default now());
create table if not exists trainees (id uuid primary key default gen_random_uuid(), event_id uuid not null references events(id) on delete cascade, name text not null, code uuid not null unique default gen_random_uuid(), quota integer check(quota between 0 and 100));
create table if not exists guests (id uuid primary key default gen_random_uuid(), event_id uuid not null references events(id) on delete cascade, token uuid not null unique default gen_random_uuid(), name text not null, category text not null, organisation text default '', seat text default '', details jsonb default '{}', trainee_id uuid references trainees(id) on delete restrict, source text default 'import', arrived_at timestamptz, counter text, created_at timestamptz default now());
create index if not exists guest_event on guests(event_id);
create index if not exists guest_trainee on guests(trainee_id);
create table if not exists attendance_log (id bigint generated always as identity primary key, event_id uuid not null references events(id) on delete cascade, guest_id uuid references guests(id) on delete set null, action text not null, counter text, at timestamptz default now());
alter table events enable row level security; alter table trainees enable row level security; alter table guests enable row level security; alter table attendance_log enable row level security;
create or replace function register_trainee_guests(eid uuid, invite uuid, entries jsonb) returns setof guests language plpgsql as $$
declare t trainees; e events; n integer;
begin
 select * into t from trainees where event_id=eid and code=invite for update;
 if not found then raise exception 'Invalid trainee code'; end if;
 select * into e from events where id=eid for share;
 if not e.trainee_open then raise exception 'Registration closed'; end if;
 select count(*) into n from guests where trainee_id=t.id;
 if jsonb_typeof(entries) <> 'array' or jsonb_array_length(entries)<1 or n+jsonb_array_length(entries)>coalesce(t.quota,e.quota) then raise exception 'Guest allocation exceeded'; end if;
 if not ('Trainee Guest'=any(e.categories)) then raise exception 'Trainee Guest category missing'; end if;
 return query insert into guests(event_id,name,category,organisation,details,trainee_id,source) select eid,trim(x->>'name'),'Trainee Guest',coalesce(x->>'organisation',''),coalesce(x->'details','{}'),t.id,'trainee' from jsonb_array_elements(entries) x returning *;
end; $$;
create or replace function checkin_guest(eid uuid, tok uuid, station text) returns jsonb language plpgsql as $$
declare g guests; outcome text;
begin
 select * into g from guests where event_id=eid and token=tok for update;
 if not found then return jsonb_build_object('status','invalid'); end if;
 if g.arrived_at is null then update guests set arrived_at=now(),counter=station where id=g.id returning * into g; outcome:='success'; else outcome:='duplicate'; end if;
 insert into attendance_log(event_id,guest_id,action,counter) values(eid,g.id,outcome,station);
 return jsonb_build_object('status',outcome,'guest',to_jsonb(g)-'details'-'token'-'trainee_id');
end; $$;
revoke execute on function register_trainee_guests(uuid,uuid,jsonb) from public,anon,authenticated;
revoke execute on function checkin_guest(uuid,uuid,text) from public,anon,authenticated;
grant execute on function register_trainee_guests(uuid,uuid,jsonb) to service_role;
grant execute on function checkin_guest(uuid,uuid,text) to service_role;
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
begin;
create table if not exists public.ticket_artwork (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 filename text not null,
 image_data text not null,
 created_at timestamptz not null default now()
);
alter table public.ticket_artwork enable row level security;
revoke all on public.ticket_artwork from anon, authenticated;
grant select,insert,update,delete on public.ticket_artwork to service_role;
create index if not exists ticket_artwork_event_idx on public.ticket_artwork(event_id);
commit;
begin;
create or replace function public.save_admin_guest(eid uuid,gid uuid,inviter uuid,entry jsonb) returns public.guests language plpgsql set search_path=public as $$
declare e events; t trainees; g guests; n integer;
begin
 select * into e from events where id=eid for share;
 if not found then raise exception 'Invalid event'; end if;
 if gid is not null then
   select * into g from guests where id=gid and event_id=eid for update;
   if not found then raise exception 'Invalid guest'; end if;
 end if;
 if inviter is not null then
   select * into t from trainees where id=inviter and event_id=eid for update;
   if not found then raise exception 'Invalid inviter'; end if;
   select count(*) into n from guests where event_id=eid and trainee_id=inviter and id is distinct from gid;
   if n>=coalesce(t.quota,e.quota) and (gid is null or g.trainee_id is distinct from inviter) then raise exception 'Guest allocation exceeded. Increase the inviter quota first.'; end if;
 end if;
 if not ((entry->>'category')=any(e.categories)) or nullif(trim(entry->>'name'),'') is null then raise exception 'Invalid guest details'; end if;
 if gid is null then
   insert into guests(event_id,name,category,organisation,seat,details,trainee_id,source) values(eid,entry->>'name',entry->>'category',entry->>'organisation',entry->>'seat',entry->'details',inviter,'manual') returning * into g;
 else
   update guests set name=entry->>'name',category=entry->>'category',organisation=entry->>'organisation',seat=entry->>'seat',details=entry->'details',trainee_id=inviter where id=gid and event_id=eid returning * into g;
 end if;
 return g;
end; $$;
revoke execute on function public.save_admin_guest(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_admin_guest(uuid,uuid,uuid,jsonb) to service_role;
commit;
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
begin;
alter table public.trainees add column if not exists artwork_number text;
create unique index if not exists trainees_event_artwork_number_unique on public.trainees(event_id, artwork_number) where artwork_number is not null;
alter table public.trainees drop constraint if exists trainees_artwork_number_format;
alter table public.trainees add constraint trainees_artwork_number_format check (artwork_number is null or artwork_number ~ '^(0|[1-9][0-9]{0,29})$');
commit;
BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS attendance_fields jsonb NOT NULL DEFAULT '{}';
ALTER TABLE public.guests ADD COLUMN IF NOT EXISTS arrival_method text;
CREATE OR REPLACE FUNCTION public.attendance_checkin(eid uuid,tok uuid,station text,method text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE g public.guests; outcome text;
BEGIN
 IF method NOT IN ('QR','Manual') THEN RAISE EXCEPTION 'Invalid method'; END IF;
 SELECT * INTO g FROM public.guests WHERE event_id=eid AND token=tok FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid'); END IF;
 IF g.arrived_at IS NULL THEN
 UPDATE public.guests SET arrived_at=now(),counter=station,arrival_method=method WHERE id=g.id RETURNING * INTO g;
 outcome:='success'; ELSE outcome:='duplicate'; END IF;
 INSERT INTO public.attendance_log(event_id,guest_id,action,counter) VALUES(eid,g.id,outcome,station);
 RETURN jsonb_build_object('status',outcome,'guest',to_jsonb(g)-'token');
END; $$;
CREATE OR REPLACE FUNCTION public.attendance_undo(eid uuid,gid uuid,station text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 UPDATE public.guests SET arrived_at=NULL,counter=NULL,arrival_method=NULL WHERE event_id=eid AND id=gid AND arrived_at IS NOT NULL;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.attendance_log(event_id,guest_id,action,counter) VALUES(eid,gid,'undo',station);
 RETURN true;
END; $$;
REVOKE EXECUTE ON FUNCTION public.attendance_checkin(uuid,uuid,text,text),public.attendance_undo(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_checkin(uuid,uuid,text,text),public.attendance_undo(uuid,uuid,text) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
BEGIN;
CREATE TABLE IF NOT EXISTS public.registration_counters (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
 name text NOT NULL, personnel text NOT NULL DEFAULT '', categories text[] NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'Closed' CHECK(status IN ('Open','Temporarily Closed','Closed')),
 credential_hash text NOT NULL, last_seen timestamptz, archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.registration_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registration_counters FROM anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.registration_counters TO service_role;
ALTER TABLE public.guests ADD COLUMN IF NOT EXISTS counter_id uuid REFERENCES public.registration_counters(id) ON DELETE SET NULL;
ALTER TABLE public.attendance_log ADD COLUMN IF NOT EXISTS counter_id uuid REFERENCES public.registration_counters(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS counter_event_idx ON public.registration_counters(event_id);
CREATE INDEX IF NOT EXISTS guest_counter_idx ON public.guests(counter_id);
CREATE OR REPLACE FUNCTION public.counter_checkin(eid uuid,cid uuid,secret_hash text,tok uuid,method text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE c public.registration_counters; g public.guests; outcome text;
BEGIN
 IF method NOT IN ('QR','Manual') THEN RAISE EXCEPTION 'Invalid method'; END IF;
 SELECT * INTO c FROM public.registration_counters WHERE id=cid AND event_id=eid AND credential_hash=secret_hash AND NOT archived FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','denied'); END IF;
 IF c.status<>'Open' THEN RETURN jsonb_build_object('status','closed'); END IF;
 SELECT * INTO g FROM public.guests WHERE event_id=eid AND token=tok FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid'); END IF;
 IF cardinality(c.categories)>0 AND NOT(g.category=ANY(c.categories)) THEN RETURN jsonb_build_object('status','wrong_category'); END IF;
 IF g.arrived_at IS NULL THEN
 UPDATE public.guests SET arrived_at=now(),counter=c.name,counter_id=c.id,arrival_method=method WHERE id=g.id RETURNING * INTO g;
 outcome:='success'; ELSE outcome:='duplicate'; END IF;
 INSERT INTO public.attendance_log(event_id,guest_id,action,counter,counter_id) VALUES(eid,g.id,outcome,c.name,c.id);
 UPDATE public.registration_counters SET last_seen=now() WHERE id=c.id;
 RETURN jsonb_build_object('status',outcome,'guest',to_jsonb(g)-'token');
END; $$;
CREATE OR REPLACE FUNCTION public.attendance_undo(eid uuid,gid uuid,station text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE prior uuid;
BEGIN
 SELECT counter_id INTO prior FROM public.guests WHERE event_id=eid AND id=gid AND arrived_at IS NOT NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.guests SET arrived_at=NULL,counter=NULL,counter_id=NULL,arrival_method=NULL WHERE event_id=eid AND id=gid;
 INSERT INTO public.attendance_log(event_id,guest_id,action,counter,counter_id) VALUES(eid,gid,'undo',station,prior);
 RETURN true;
END; $$;
REVOKE EXECUTE ON FUNCTION public.counter_checkin(uuid,uuid,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.counter_checkin(uuid,uuid,text,uuid,text) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS sitrep_settings jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMIT;
NOTIFY pgrst, 'reload schema';
