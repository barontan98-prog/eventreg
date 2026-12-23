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

-- v0.10 accounts and access permissions
BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS allow_station_links boolean NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS public.eventreg_roles (
 id text PRIMARY KEY, name text NOT NULL, permissions text[] NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS public.eventreg_users (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 name text NOT NULL, username text NOT NULL UNIQUE CHECK(username=lower(username)),
 email text NOT NULL UNIQUE, role text NOT NULL,
 event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
 counter_id uuid REFERENCES public.registration_counters(id) ON DELETE SET NULL,
 usher_id uuid REFERENCES public.event_ushers(id) ON DELETE SET NULL,
 zone_id text NOT NULL DEFAULT '', active boolean NOT NULL DEFAULT true,
 expires_at timestamptz, must_change_password boolean NOT NULL DEFAULT true,
 session_after bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(role <> 'coordinator' OR (event_id IS NULL AND expires_at IS NULL))
);
CREATE TABLE IF NOT EXISTS public.eventreg_user_activity (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid,
 actor_name text NOT NULL, event_id uuid, action text NOT NULL,
 outcome text NOT NULL DEFAULT 'accepted', target_id uuid,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.eventreg_user_activity ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'accepted';
ALTER TABLE public.eventreg_user_activity ADD COLUMN IF NOT EXISTS target_id uuid;
ALTER TABLE public.eventreg_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eventreg_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eventreg_user_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.eventreg_roles,public.eventreg_users,public.eventreg_user_activity FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.eventreg_roles,public.eventreg_users,public.eventreg_user_activity TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.eventreg_user_activity_id_seq TO service_role;
-- Serialize coordinator changes; keep at least one active coordinator once bootstrapped.
CREATE OR REPLACE FUNCTION public.eventreg_keep_coordinator() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE removing boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(731010);
 IF TG_OP='DELETE' THEN removing:=true; ELSE removing:=NEW.role<>'coordinator' OR NOT NEW.active; END IF;
 IF OLD.role='coordinator' AND OLD.active AND removing THEN
  IF NOT EXISTS(SELECT 1 FROM public.eventreg_users WHERE id<>OLD.id AND role='coordinator' AND active) THEN
   RAISE EXCEPTION 'The last active Event Coordinator cannot be removed or disabled';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS eventreg_keep_coordinator ON public.eventreg_users;
CREATE TRIGGER eventreg_keep_coordinator BEFORE UPDATE OR DELETE ON public.eventreg_users FOR EACH ROW EXECUTE FUNCTION public.eventreg_keep_coordinator();
-- Single-use bootstrap, even if two requests arrive simultaneously.
CREATE OR REPLACE FUNCTION public.eventreg_bootstrap(profile jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(731010);
 IF EXISTS(SELECT 1 FROM public.eventreg_users WHERE role='coordinator') THEN RAISE EXCEPTION 'Coordinator setup already completed'; END IF;
 INSERT INTO public.eventreg_users(id,name,username,email,role,active,must_change_password)
 VALUES((profile->>'id')::uuid,profile->>'name',profile->>'username',profile->>'email','coordinator',true,false);
END; $$;
REVOKE EXECUTE ON FUNCTION public.eventreg_bootstrap(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.eventreg_bootstrap(jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION public.eventreg_keep_coordinator() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.seating_mark_scoped(eid uuid,gid uuid,marked boolean,zone text) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM events WHERE id=eid FOR UPDATE;
 UPDATE guests SET seated_at=CASE WHEN marked THEN coalesce(seated_at,now()) ELSE NULL END
 WHERE event_id=eid AND id=gid AND seating_target IS NOT NULL AND (zone='' OR seating_target=zone) AND (NOT marked OR arrived_at IS NOT NULL);
 IF NOT FOUND THEN RAISE EXCEPTION 'Guest must be checked in, allocated and within your assigned zone'; END IF;
END; $$;
REVOKE EXECUTE ON FUNCTION public.seating_mark_scoped(uuid,uuid,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.seating_mark_scoped(uuid,uuid,boolean,text) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
BEGIN;
ALTER TABLE public.trainees ADD COLUMN IF NOT EXISTS arrived_at timestamptz, ADD COLUMN IF NOT EXISTS counter text, ADD COLUMN IF NOT EXISTS counter_id uuid REFERENCES public.registration_counters(id) ON DELETE SET NULL;
ALTER TABLE public.guests ADD COLUMN IF NOT EXISTS attendance_phone text DEFAULT '', ADD COLUMN IF NOT EXISTS attendance_designation text DEFAULT '';
ALTER TABLE public.attendance_log ADD COLUMN IF NOT EXISTS trainee_id uuid REFERENCES public.trainees(id) ON DELETE SET NULL;
CREATE OR REPLACE FUNCTION public.attendance_trainee_mark(eid uuid,tid uuid,cid uuid,secret_hash text,station text,category text,undo boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE c registration_counters; t trainees; outcome text; prior uuid;
BEGIN
 IF cid IS NOT NULL THEN
  SELECT * INTO c FROM registration_counters WHERE id=cid AND event_id=eid AND credential_hash=secret_hash AND NOT archived FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','denied'); END IF;
  IF c.status<>'Open' THEN RETURN jsonb_build_object('status','closed'); END IF;
  IF cardinality(c.categories)>0 AND NOT(category=ANY(c.categories)) THEN RETURN jsonb_build_object('status','wrong_category'); END IF;
  station:=c.name;
 END IF;
 SELECT * INTO t FROM trainees WHERE id=tid AND event_id=eid FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid'); END IF;
 prior:=t.counter_id;
 IF undo THEN
  IF t.arrived_at IS NULL THEN RETURN jsonb_build_object('status','duplicate'); END IF;
  UPDATE trainees SET arrived_at=NULL,counter=NULL,counter_id=NULL WHERE id=tid RETURNING * INTO t;
  outcome:='undo';
 ELSIF t.arrived_at IS NULL THEN
  UPDATE trainees SET arrived_at=now(),counter=station,counter_id=cid WHERE id=tid RETURNING * INTO t;
  outcome:='success';
 ELSE outcome:='duplicate'; END IF;
 INSERT INTO attendance_log(event_id,trainee_id,action,counter,counter_id) VALUES(eid,tid,outcome,station,CASE WHEN undo THEN prior ELSE cid END);
 RETURN jsonb_build_object('status',outcome,'trainee',to_jsonb(t)-'code');
END; $$;
CREATE OR REPLACE FUNCTION public.attendance_walkin(eid uuid,cid uuid,secret_hash text,station text,inviter uuid,entry jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE c registration_counters; g guests;
BEGIN
 IF cid IS NOT NULL THEN
  SELECT * INTO c FROM registration_counters WHERE id=cid AND event_id=eid AND credential_hash=secret_hash AND NOT archived FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','denied'); END IF;
  IF c.status<>'Open' THEN RETURN jsonb_build_object('status','closed'); END IF;
  IF cardinality(c.categories)>0 AND NOT((entry->>'category')=ANY(c.categories)) THEN RETURN jsonb_build_object('status','wrong_category'); END IF;
  station:=c.name;
 END IF;
 g:=save_admin_guest(eid,NULL,inviter,entry);
 UPDATE guests SET source='walkin',attendance_phone=coalesce(entry->>'attendance_phone',''),attendance_designation=coalesce(entry->>'attendance_designation',''),arrived_at=now(),counter=station,counter_id=cid,arrival_method='Manual' WHERE id=g.id RETURNING * INTO g;
 INSERT INTO attendance_log(event_id,guest_id,action,counter,counter_id) VALUES(eid,g.id,'success',station,cid);
 RETURN jsonb_build_object('status','success','guest',to_jsonb(g)-'token');
END; $$;
REVOKE EXECUTE ON FUNCTION public.attendance_trainee_mark(uuid,uuid,uuid,text,text,text,boolean),public.attendance_walkin(uuid,uuid,text,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_trainee_mark(uuid,uuid,uuid,text,text,text,boolean),public.attendance_walkin(uuid,uuid,text,text,uuid,jsonb) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS attendance_config jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMIT;
NOTIFY pgrst,'reload schema';
BEGIN;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS workspace_config jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMIT;
NOTIFY pgrst,'reload schema';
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

BEGIN;
-- Existing installations: set eventreg.initial_super_admin to the chosen active
-- coordinator username in this transaction BEFORE running the migration body.
-- Fresh installations have no existing coordinator accounts and need no setting.
CREATE TABLE IF NOT EXISTS public.eventreg_coordinator_events (
 user_id uuid NOT NULL REFERENCES public.eventreg_users(id) ON DELETE CASCADE,
 event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
 PRIMARY KEY (user_id,event_id)
);
CREATE INDEX IF NOT EXISTS eventreg_coordinator_events_event_idx ON public.eventreg_coordinator_events(event_id);
ALTER TABLE public.eventreg_coordinator_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.eventreg_coordinator_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.eventreg_coordinator_events TO service_role;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS created_by_coordinator uuid REFERENCES public.eventreg_users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS events_creator_coordinator_idx ON public.events(created_by_coordinator);
-- Automatically grant access to a newly created event in the same transaction.
CREATE OR REPLACE FUNCTION public.eventreg_grant_created_event() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.created_by_coordinator IS NOT NULL THEN
  PERFORM 1 FROM public.eventreg_users WHERE id=NEW.created_by_coordinator AND role='coordinator' AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid event creator'; END IF;
  INSERT INTO public.eventreg_coordinator_events(user_id,event_id) VALUES(NEW.created_by_coordinator,NEW.id);
 END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS eventreg_grant_created_event ON public.events;
CREATE TRIGGER eventreg_grant_created_event AFTER INSERT ON public.events FOR EACH ROW EXECUTE FUNCTION public.eventreg_grant_created_event();
REVOKE ALL ON FUNCTION public.eventreg_grant_created_event() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.eventreg_assign_coordinator_events(uid uuid,eids uuid[]) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.eventreg_users WHERE id=uid AND role='coordinator' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Select an Event Coordinator'; END IF;
 IF eids IS NULL OR EXISTS(SELECT 1 FROM unnest(eids) v WHERE v IS NULL OR NOT EXISTS(SELECT 1 FROM public.events e WHERE e.id=v)) THEN RAISE EXCEPTION 'Invalid event assignment'; END IF;
 DELETE FROM public.eventreg_coordinator_events WHERE user_id=uid AND NOT(event_id=ANY(eids));
 INSERT INTO public.eventreg_coordinator_events(user_id,event_id)
 SELECT uid,v FROM unnest(eids) v ON CONFLICT DO NOTHING;
END; $$;
REVOKE ALL ON FUNCTION public.eventreg_assign_coordinator_events(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.eventreg_assign_coordinator_events(uuid,uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.eventreg_clear_coordinator_events() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF OLD.role='coordinator' AND NEW.role<>'coordinator' THEN
  DELETE FROM public.eventreg_coordinator_events WHERE user_id=NEW.id;
 END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS eventreg_clear_coordinator_events ON public.eventreg_users;
CREATE TRIGGER eventreg_clear_coordinator_events AFTER UPDATE OF role ON public.eventreg_users FOR EACH ROW EXECUTE FUNCTION public.eventreg_clear_coordinator_events();
REVOKE ALL ON FUNCTION public.eventreg_clear_coordinator_events() FROM PUBLIC,anon,authenticated;

-- Guard both privileged roles against individual station assignments.
ALTER TABLE public.eventreg_users DROP CONSTRAINT IF EXISTS eventreg_users_manager_scope;
ALTER TABLE public.eventreg_users ADD CONSTRAINT eventreg_users_manager_scope CHECK
 (role NOT IN ('coordinator','super_admin') OR (event_id IS NULL AND expires_at IS NULL AND counter_id IS NULL AND usher_id IS NULL));

-- Replace the old last-coordinator guard before promoting the approved account.
CREATE OR REPLACE FUNCTION public.eventreg_keep_coordinator() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE removing boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(731010);
 IF TG_OP='DELETE' THEN removing:=true; ELSE removing:=NEW.role<>'super_admin' OR NOT NEW.active; END IF;
 IF OLD.role='super_admin' AND OLD.active AND removing THEN
  IF NOT EXISTS(SELECT 1 FROM public.eventreg_users WHERE id<>OLD.id AND role='super_admin' AND active) THEN
   RAISE EXCEPTION 'The last active Super Admin cannot be removed or disabled';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END; $$;
DO $$
DECLARE chosen text:=current_setting('eventreg.initial_super_admin',true);
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.eventreg_users WHERE role='super_admin' AND active)
    AND EXISTS(SELECT 1 FROM public.eventreg_users WHERE role='coordinator') THEN
  IF chosen IS NULL OR NOT EXISTS(SELECT 1 FROM public.eventreg_users WHERE username=chosen AND role='coordinator' AND active) THEN
   RAISE EXCEPTION 'Specify an active existing coordinator as eventreg.initial_super_admin before upgrading';
  END IF;
  UPDATE public.eventreg_users SET role='super_admin',session_after=extract(epoch FROM clock_timestamp())::bigint
    WHERE username=chosen AND role='coordinator' AND active;
 END IF;
END; $$;
CREATE OR REPLACE FUNCTION public.eventreg_bootstrap(profile jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(731010);
 IF EXISTS(SELECT 1 FROM public.eventreg_users WHERE role IN ('coordinator','super_admin')) THEN RAISE EXCEPTION 'Super Admin setup already completed'; END IF;
 INSERT INTO public.eventreg_users(id,name,username,email,role,active,must_change_password)
 VALUES((profile->>'id')::uuid,profile->>'name',profile->>'username',profile->>'email','super_admin',true,false);
END; $$;
REVOKE EXECUTE ON FUNCTION public.eventreg_bootstrap(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.eventreg_bootstrap(jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION public.eventreg_keep_coordinator() FROM PUBLIC,anon,authenticated;
COMMIT;
NOTIFY pgrst,'reload schema';

BEGIN;
ALTER TABLE public.eventreg_users ADD COLUMN IF NOT EXISTS managed_counter boolean NOT NULL DEFAULT false;
ALTER TABLE public.eventreg_users ADD COLUMN IF NOT EXISTS counter_password_ciphertext text;
CREATE UNIQUE INDEX IF NOT EXISTS eventreg_one_managed_counter_account ON public.eventreg_users(counter_id) WHERE managed_counter AND counter_id IS NOT NULL;
-- Existing account table is service-role only. No client or anonymous reads.
ALTER TABLE public.eventreg_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.eventreg_users FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.eventreg_users TO service_role;
COMMIT;
BEGIN;
ALTER TABLE public.registration_counters ADD COLUMN IF NOT EXISTS login_mode text NOT NULL DEFAULT 'generic' CHECK (login_mode IN ('generic','named'));
-- Existing IC stations must use individually assigned Registration IC accounts.
UPDATE public.registration_counters
SET login_mode='named',credential_hash=replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''),last_seen=NULL
WHERE login_mode='generic' AND name ~* '^\s*registration\s+ic(\s+[0-9]+)?\s*$';
UPDATE public.eventreg_users u SET active=false,session_after=extract(epoch FROM clock_timestamp())::bigint+1
FROM public.registration_counters c WHERE u.counter_id=c.id AND u.managed_counter AND c.login_mode='named' AND u.active;
COMMIT;
-- Shared queue-card check-in state. No existing attendance or account changes.
alter table public.registration_counters
 add column if not exists desk_revision bigint not null default 0,
 add column if not exists desk_state jsonb not null default '{}'::jsonb;
alter table public.registration_counters enable row level security;
revoke all on public.registration_counters from anon,authenticated;
grant select,insert,update,delete on public.registration_counters to service_role;

-- Lock the same records as ordinary check-in, while confirming that the
-- selection, verified card snapshot and nominal-roll revision are still current.
create or replace function public.eventreg_queue_mark(
 eid uuid, tid uuid, cid uuid, secret_hash text, station text, category text,
 revision bigint, roster_revision bigint, snapshot text
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare c public.registration_counters; t public.trainees; cfg jsonb; result jsonb;
begin
 select workspace_config into cfg from public.events where id=eid for share;
 if not found or cfg #>> '{features,queueCards}' is distinct from 'true'
 or cfg #>> '{queueCardManifest,syncedAt}' is distinct from snapshot then
  return jsonb_build_object('status','queue_changed');
 end if;
 select * into c from public.registration_counters where id=cid and event_id=eid
  and credential_hash=secret_hash and not archived for update;
 if not found then return jsonb_build_object('status','denied'); end if;
 if c.status <> 'Open' then return jsonb_build_object('status','closed'); end if;
 if c.desk_revision <> revision or c.desk_state->>'id' is distinct from tid::text
 or c.desk_state->>'status' is distinct from 'queue_verified'
 or c.desk_state->>'snapshot' is distinct from snapshot
 or c.desk_state->>'completedAt' is not null then
  return jsonb_build_object('status','queue_changed');
 end if;
 select * into t from public.trainees where id=tid and event_id=eid for update;
 if not found then return jsonb_build_object('status','invalid'); end if;
 if t.grid_revision <> roster_revision then return jsonb_build_object('status','queue_changed'); end if;
 result:=public.attendance_trainee_mark(eid,tid,cid,secret_hash,station,category,false);
 if result->>'status' in ('success','duplicate') then
  update public.registration_counters set desk_state=desk_state||jsonb_build_object('completedAt',clock_timestamp()),desk_revision=desk_revision+1 where id=cid;
 end if;
 return result;
end; $$;
revoke execute on function public.eventreg_queue_mark(uuid,uuid,uuid,text,text,text,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.eventreg_queue_mark(uuid,uuid,uuid,text,text,text,bigint,bigint,text) to service_role;
notify pgrst,'reload schema';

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
