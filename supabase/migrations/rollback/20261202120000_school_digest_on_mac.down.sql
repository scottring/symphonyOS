drop function if exists public.finish_school_digest(date, text, jsonb, integer, timestamptz, uuid);
drop table if exists public.school_digest_events;
drop table if exists public.school_feed_messages;
notify pgrst, 'reload schema';
