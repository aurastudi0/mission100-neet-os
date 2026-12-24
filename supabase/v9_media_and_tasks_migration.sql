-- =============================================================================
-- Mission 100 NEET 2027 — v9 Multi-Photo Proofs & Daily Tasks Vault Migration
-- Run ONCE in Supabase SQL Editor.
-- Preserves 100% of existing v8 data & enforces Strict Today-Only IST Lock.
-- =============================================================================

-- 1. Daily Multi-Photo Proofs (3 Fixed Fitness Slots: Gym, Run, Walking + Unlimited Study Proofs)
create table if not exists public.daily_media_proofs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default 'mission100-owner',
  schedule_date date not null,
  category text not null check (category in ('Gym', 'Run', 'Walking', 'Study')),
  caption text,
  b2_key text not null,
  mime_type text not null default 'image/webp',
  created_at timestamptz not null default now()
);

create index if not exists idx_media_proofs_user_date
  on public.daily_media_proofs(user_id, schedule_date, category);

-- 2. Daily Tasks Vault (PDFs, Images, and Text Questions per day)
create table if not exists public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default 'mission100-owner',
  schedule_date date not null,
  item_type text not null check (item_type in ('pdf', 'image', 'text')),
  title text not null,
  content_text text,
  subject_tag text not null default 'General',
  b2_key text,
  file_name text,
  mime_type text,
  file_size_bytes int,
  is_done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_daily_tasks_user_date
  on public.daily_tasks(user_id, schedule_date);

-- 3. Attach Strict TODAY-ONLY IST Lock Trigger to BOTH new tables
drop trigger if exists trg_lock_media_proofs on public.daily_media_proofs;
create trigger trg_lock_media_proofs
before insert or update or delete on public.daily_media_proofs
for each row execute function public.enforce_date_close_lock();

drop trigger if exists trg_lock_daily_tasks on public.daily_tasks;
create trigger trg_lock_daily_tasks
before insert or update or delete on public.daily_tasks
for each row execute function public.enforce_date_close_lock();

-- 4. Row Level Security (Read-only for anon/auth; writes go through server API with service_role)
alter table public.daily_media_proofs enable row level security;
alter table public.daily_tasks enable row level security;

drop policy if exists "Public realtime read media proofs" on public.daily_media_proofs;
create policy "Public realtime read media proofs"
  on public.daily_media_proofs for select to anon, authenticated using (true);

drop policy if exists "Public realtime read daily tasks" on public.daily_tasks;
create policy "Public realtime read daily tasks"
  on public.daily_tasks for select to anon, authenticated using (true);

-- 5. Realtime Replication & Grants
alter table public.daily_media_proofs replica identity full;
alter table public.daily_tasks replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_media_proofs'
  ) then
    alter publication supabase_realtime add table public.daily_media_proofs;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'daily_tasks'
  ) then
    alter publication supabase_realtime add table public.daily_tasks;
  end if;
end $$;

grant select, insert, update, delete on table public.daily_media_proofs to service_role, authenticated, anon;
grant select, insert, update, delete on table public.daily_tasks to service_role, authenticated, anon;
