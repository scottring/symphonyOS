-- Rollback for 20261231170000_kid_days.sql. Removes every saved day and its marks.
drop table if exists public.kid_day_marks;
drop table if exists public.kid_days;
