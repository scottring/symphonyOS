-- A task can run over several days ("family trip to New York, Dec 24-27"):
-- scheduled_for is the first day, ends_on the last (a local date, inclusive).
-- Null for the usual one-day or undated task.
alter table public.tasks add column if not exists ends_on date;

comment on column public.tasks.ends_on is
  'Last day (inclusive, local date) of a task that runs over several days; scheduled_for is the first.';

-- Kept right for every writer, including apps and pages that don't know the
-- column: no day clears the range, moving the first day moves the last with
-- it (same length), and a last day not after the first is no range at all.
-- Local days as tasks_align_week_to_day reads them.
create or replace function public.tasks_keep_range()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  first_day date;
  was_day date;
begin
  if new.scheduled_for is null then
    new.ends_on := null;
    return new;
  end if;
  first_day := (new.scheduled_for at time zone 'America/New_York')::date;
  if tg_op = 'UPDATE' and old.ends_on is not null and old.scheduled_for is not null
     and new.ends_on is not distinct from old.ends_on then
    was_day := (old.scheduled_for at time zone 'America/New_York')::date;
    if first_day <> was_day then
      new.ends_on := old.ends_on + (first_day - was_day);
    end if;
  end if;
  if new.ends_on is not null and new.ends_on <= first_day then
    new.ends_on := null;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_keep_range on public.tasks;
create trigger tasks_keep_range
  before insert or update of scheduled_for, ends_on on public.tasks
  for each row execute function public.tasks_keep_range();
