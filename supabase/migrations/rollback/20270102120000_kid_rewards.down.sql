-- Marks above 20 stop this on purpose: a kid's minutes are never lowered.
alter table public.kid_day_marks drop constraint if exists kid_day_marks_minutes_check;
alter table public.kid_day_marks add constraint kid_day_marks_minutes_check check (minutes in (0, 10, 20));
