-- A part of a kid's day can be worth more than 20 minutes (Scott, 2027-01-02:
-- "what the new parameters are … how to score it"). What it is worth stays
-- with the plan; a mark is the minutes it really earned: none, half with
-- help, or all of it. 20 is still the usual.
alter table public.kid_day_marks drop constraint if exists kid_day_marks_minutes_check;
alter table public.kid_day_marks add constraint kid_day_marks_minutes_check check (minutes in (0, 10, 20, 30, 40, 60));
