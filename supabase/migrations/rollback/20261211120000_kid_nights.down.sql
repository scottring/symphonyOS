-- Rollback for 20261211120000_kid_nights.sql. Removes every saved night.
drop function if exists public.set_kid_night(uuid, date, text);
drop table if exists public.kid_nights;
