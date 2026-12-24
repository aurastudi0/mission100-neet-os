-- =============================================================================
-- Mission 100 NEET 2027 — Instant Cross-Device Sync Migration (v2)
-- Run this ONCE in Supabase SQL Editor to fix cross-device sync immediately.
-- Safe & idempotent (will not delete your lectures table).
-- =============================================================================

-- 1. Drop auth.users foreign key & switch user_id to text so single-owner sync
--    works immediately across phone, tablet, and desktop without login friction.
alter table if exists public.user_class_overrides
  drop constraint if exists user_class_overrides_user_id_fkey;

alter table if exists public.daily_physical_goals
  drop constraint if exists daily_physical_goals_user_id_fkey;

-- Drop old RLS policies referencing auth.uid() = user_id before altering column type
drop policy if exists "Users manage own class overrides" on public.user_class_overrides;
drop policy if exists "Users manage own physical goals" on public.daily_physical_goals;
drop policy if exists "Public realtime read class overrides" on public.user_class_overrides;
drop policy if exists "Public realtime read physical goals" on public.daily_physical_goals;

alter table public.user_class_overrides
  alter column user_id type text using user_id::text,
  alter column user_id set default 'mission100-owner';

alter table public.daily_physical_goals
  alter column user_id type text using user_id::text,
  alter column user_id set default 'mission100-owner';

-- 2. Allow read-only Realtime delivery to browser clients (all writes still go
--    strictly through Next.js server API routes with SERVICE_ROLE_KEY + IST lock)
create policy "Public realtime read class overrides"
  on public.user_class_overrides for select to anon, authenticated
  using (true);

create policy "Public realtime read physical goals"
  on public.daily_physical_goals for select to anon, authenticated
  using (true);

-- 3. Enable full replica identity & Supabase Realtime publication for both tables
alter table public.user_class_overrides replica identity full;
alter table public.daily_physical_goals replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_class_overrides'
  ) then
    alter publication supabase_realtime add table public.user_class_overrides;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_physical_goals'
  ) then
    alter publication supabase_realtime add table public.daily_physical_goals;
  end if;
end $$;
