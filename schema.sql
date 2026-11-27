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
