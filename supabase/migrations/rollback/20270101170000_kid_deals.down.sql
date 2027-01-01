-- Rollback for 20270101170000_kid_deals.sql. Removes every saved deal and note.
drop function if exists public.agree_kid_deal(uuid, timestamptz);
drop table if exists public.kid_day_notes;
drop table if exists public.kid_deals;
drop function if exists public.kid_deals_changed();
