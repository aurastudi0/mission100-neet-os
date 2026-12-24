-- =============================================================================
-- Mission 100 NEET 2027 — v5 Strict TODAY-ONLY Immutability Trigger + Grants
-- Run ONCE in Supabase SQL Editor.
-- Blocks ALL writes to BOTH past dates (< today IST) AND future dates (> today IST).
-- =============================================================================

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
    raise exception 'DATE_CLOSED_PAST: Past date % is permanently closed (today IST is %)', target_date, today_ist
      using errcode = 'P0001';
  end if;

  if target_date > today_ist then
    raise exception 'DATE_LOCKED_FUTURE: Future date % cannot be edited before it arrives (today IST is %)', target_date, today_ist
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

-- Ensure full sync grants remain intact
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.user_class_overrides to service_role, authenticated, anon;
grant select, insert, update, delete on table public.daily_physical_goals to service_role, authenticated, anon;
grant select on table public.lectures to service_role, authenticated, anon;
