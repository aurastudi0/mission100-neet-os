-- =============================================================================
-- Mission 100 NEET 2027 — v10 Private Daily Diary Migration
-- Run ONCE in Supabase SQL Editor.
-- Preserves 100% of existing data & enforces Strict Today-Only IST Lock.
-- =============================================================================

create table if not exists public.daily_diary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default 'mission100-owner',
  schedule_date date not null,
  mood_tag text not null default 'Focused',
  title text,
  body_text text not null default '',
  updated_at timestamptz not null default now(),
  unique(user_id, schedule_date)
);

create index if not exists idx_diary_user_date
  on public.daily_diary_entries(user_id, schedule_date);

-- Attach Strict TODAY-ONLY IST Lock Trigger
drop trigger if exists trg_lock_diary_entries on public.daily_diary_entries;
create trigger trg_lock_diary_entries
before insert or update or delete on public.daily_diary_entries
for each row execute function public.enforce_date_close_lock();

-- Row Level Security
alter table public.daily_diary_entries enable row level security;

drop policy if exists "Public realtime read diary entries" on public.daily_diary_entries;
create policy "Public realtime read diary entries"
  on public.daily_diary_entries for select to anon, authenticated using (true);

-- Realtime Replication & Grants
alter table public.daily_diary_entries replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_diary_entries'
  ) then
    alter publication supabase_realtime add table public.daily_diary_entries;
  end if;
end $$;

grant select, insert, update, delete on table public.daily_diary_entries to service_role, authenticated, anon;
