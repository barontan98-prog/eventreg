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
