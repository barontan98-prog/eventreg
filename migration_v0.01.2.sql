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
