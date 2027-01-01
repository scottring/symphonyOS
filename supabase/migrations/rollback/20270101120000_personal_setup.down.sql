-- Rollback for 20270101120000_personal_setup.sql. Removes everyone's answers,
-- prepared days and requests.
drop table if exists public.setup_requests;
drop table if exists public.day_preps;
drop table if exists public.personal_setup;
