-- =============================================================================
-- Mission 100 NEET 2027 — Supabase PostgreSQL Schema (v2 Cross-Device Sync)
-- Enforces strict Date-Close Immutability at the database engine level (IST)
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Master Merged Lectures Table (307 lectures from 6 PDFs)
create table if not exists public.lectures (
  id text primary key,
  source_file text not null,
  subject text not null,
  sub_subject text not null,
  chapter text not null,
  topic text,
  lecture_no text,
  schedule_date date not null,
  weekday text not null,
  faculty text not null,
  original_time text not null,
  default_start_24 text not null,
  mode text not null default 'Recorded'
);

create index if not exists idx_lectures_date on public.lectures(schedule_date);

-- 2. User Per-Lecture Overrides (Edited Start Time, Completion & Custom Blocks)
create table if not exists public.user_class_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default 'mission100-owner',
  lecture_id text not null,
  schedule_date date not null,
  custom_start_24 text,
  is_completed boolean not null default false,
  is_custom_block boolean not null default false,
  custom_sub_subject text,
  custom_chapter text,
  updated_at timestamptz not null default now(),
  unique(user_id, lecture_id)
);

create index if not exists idx_overrides_user_date on public.user_class_overrides(user_id, schedule_date);

-- 3. Daily Physical Goal & Backblaze B2 Workout Photo Metadata
create table if not exists public.daily_physical_goals (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default 'mission100-owner',
  schedule_date date not null,
  activity_type text check (activity_type in ('Run', 'Gym', 'Walking')),
  duration_minutes int check (duration_minutes is null or (duration_minutes >= 1 and duration_minutes <= 360)),
  distance_or_sets text,
  note text,
  photo_b2_key text,
  photo_mime_type text,
  updated_at timestamptz not null default now(),
  unique(user_id, schedule_date)
);

create index if not exists idx_goals_user_date on public.daily_physical_goals(user_id, schedule_date);

-- 4. IMMUTABILITY TRIGGER: Block edits once a date is closed (Asia/Kolkata IST)
create or replace function public.enforce_date_close_lock()
returns trigger
language plpgsql
as $$
declare
  today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  target_date date;
begin
  if (TG_OP = 'DELETE') then
    target_date := OLD.schedule_date;
  else
    target_date := NEW.schedule_date;
  end if;

  if target_date < today_ist then
    raise exception 'DATE_CLOSED_IMMUTABLE: Cannot modify records for closed date % (today IST is %)', target_date, today_ist
      using errcode = 'P0001';
  end if;

  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

drop trigger if exists trg_lock_class_overrides on public.user_class_overrides;
create trigger trg_lock_class_overrides
before insert or update or delete on public.user_class_overrides
for each row execute function public.enforce_date_close_lock();

drop trigger if exists trg_lock_physical_goals on public.daily_physical_goals;
create trigger trg_lock_physical_goals
before insert or update or delete on public.daily_physical_goals
for each row execute function public.enforce_date_close_lock();

-- 5. Row Level Security & Realtime Replication
alter table public.lectures enable row level security;
alter table public.user_class_overrides enable row level security;
alter table public.daily_physical_goals enable row level security;

create policy "Lectures readable"
  on public.lectures for select to anon, authenticated using (true);

create policy "Public realtime read class overrides"
  on public.user_class_overrides for select to anon, authenticated using (true);

create policy "Public realtime read physical goals"
  on public.daily_physical_goals for select to anon, authenticated using (true);

alter table public.user_class_overrides replica identity full;
alter table public.daily_physical_goals replica identity full;
