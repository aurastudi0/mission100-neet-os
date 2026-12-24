-- =============================================================================
-- Mission 100 NEET 2027 — v6 Daily Voice Confession + Anti-Repeat Shield
-- Run ONCE in Supabase SQL Editor. Safe & idempotent.
-- =============================================================================

create table if not exists public.daily_confessions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default 'mission100-owner',
  schedule_date date not null,
  mistake_tag text not null,
  confession_text text not null,
  next_day_rule text,
  updated_at timestamptz not null default now(),
  unique(user_id, schedule_date)
);

create index if not exists idx_confessions_user_date on public.daily_confessions(user_id, schedule_date);

-- Attach strict TODAY-ONLY immutability trigger (blocks both past & future writes)
drop trigger if exists trg_lock_daily_confessions on public.daily_confessions;
create trigger trg_lock_daily_confessions
before insert or update or delete on public.daily_confessions
for each row execute function public.enforce_date_close_lock();

-- Enable RLS, full grants, and Realtime sync
alter table public.daily_confessions enable row level security;

drop policy if exists "Allow app access daily confessions" on public.daily_confessions;
create policy "Allow app access daily confessions"
  on public.daily_confessions for all to anon, authenticated
  using (true) with check (true);

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.daily_confessions to service_role, authenticated, anon;

alter table public.daily_confessions replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_confessions'
  ) then
    alter publication supabase_realtime add table public.daily_confessions;
  end if;
end $$;
