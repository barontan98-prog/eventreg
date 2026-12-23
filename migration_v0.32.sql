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
