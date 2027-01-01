-- Rollback for 20270101190000_specials_cleanup.sql. Specials already removed
-- stay off the calendar, and the record of which they were is lost.
select cron.unschedule('specials-cleanup') where exists (select 1 from cron.job where jobname = 'specials-cleanup');
drop function if exists public.specials_cleanup();
drop table if exists public.specials_removed;
