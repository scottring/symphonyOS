-- "Only on their own tablet" (2026-12-10): a routine (or a Step) that stays
-- off the kitchen kiosk, its lists and its voice, and shows only on the
-- tablets of the people it is for. For things that are one kid's own
-- business, like a private night checklist.
-- Default false: every existing routine stays where it is.
alter table public.routines
  add column if not exists own_tablet_only boolean not null default false;
