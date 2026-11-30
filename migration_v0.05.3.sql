begin;
alter table public.trainees add column if not exists artwork_number text;
create unique index if not exists trainees_event_artwork_number_unique on public.trainees(event_id, artwork_number) where artwork_number is not null;
alter table public.trainees drop constraint if exists trainees_artwork_number_format;
alter table public.trainees add constraint trainees_artwork_number_format check (artwork_number is null or artwork_number ~ '^(0|[1-9][0-9]{0,29})$');
commit;

-- Refresh PostgREST metadata after the transaction commits.
notify pgrst, 'reload schema';

-- Verify the column is present in the intended database.
select column_name, data_type from information_schema.columns
where table_schema='public' and table_name='trainees' and column_name='artwork_number';
