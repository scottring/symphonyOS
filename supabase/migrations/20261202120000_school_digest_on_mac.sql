-- The school digest moves to Claude on Scott's laptop (spec
-- docs/superpowers/specs/2026-12-02-school-digest-on-mac-design.md).
--
-- school_feed_messages: the raw WhatsApp / ClassDojo messages the Fly worker
-- collects. The worker writes them with the service role; the laptop job reads
-- them through the Symphony MCP as Scott, and marks them handled only when the
-- day's digest has gone out (finish_school_digest). Full source text, so only
-- the adults who may review school mail can read it: never a kid's login, never
-- a paired display.
--
-- school_digest_events: the calendar events the digest added, so a later run
-- can update or delete ITS OWN events (Scott, 2026-12-02: "Claude should be
-- able to update/delete") and never one a person entered.
-- Applied by hand in prod (DDL goes through Scott).

create table if not exists public.school_feed_messages (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  connector text not null check (connector in ('whatsapp', 'classdojo')),
  source_key text not null,
  source_label text not null,
  -- 'id:<source id>' when the source gives one, else a hash of time|sender|text
  -- (connectors/src/store.ts messageKey): re-sending a message is a no-op.
  message_key text not null,
  sent_at timestamptz not null,
  sender text not null,
  text text not null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (source_key, message_key)
);
create index if not exists school_feed_messages_household_open_idx
  on public.school_feed_messages (household_id, handled_at, sent_at);

alter table public.school_feed_messages enable row level security;
revoke all on public.school_feed_messages from anon, authenticated;
grant select on public.school_feed_messages to authenticated;
grant all on public.school_feed_messages to service_role;
drop policy if exists school_feed_messages_read on public.school_feed_messages;
create policy school_feed_messages_read on public.school_feed_messages
  for select to authenticated using (public.school_mail_can_review(household_id));

create table if not exists public.school_digest_events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  calendar_id text not null,
  event_id text not null,
  event_date date not null,
  title text not null,
  source_quote text,
  status text not null default 'active' check (status in ('active', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (calendar_id, event_id)
);
create index if not exists school_digest_events_household_date_idx
  on public.school_digest_events (household_id, event_date desc);

alter table public.school_digest_events enable row level security;
revoke all on public.school_digest_events from anon, authenticated;
grant select, insert, update on public.school_digest_events to authenticated;
grant all on public.school_digest_events to service_role;
drop policy if exists school_digest_events_read on public.school_digest_events;
create policy school_digest_events_read on public.school_digest_events
  for select to authenticated using (public.school_mail_can_review(household_id));
drop policy if exists school_digest_events_insert on public.school_digest_events;
create policy school_digest_events_insert on public.school_digest_events
  for insert to authenticated
  with check (public.school_mail_can_review(household_id) and created_by = auth.uid());
drop policy if exists school_digest_events_update on public.school_digest_events;
create policy school_digest_events_update on public.school_digest_events
  for update to authenticated
  using (public.school_mail_can_review(household_id))
  with check (public.school_mail_can_review(household_id));

-- The last step of a run: keep the digest that was emailed (More → School
-- digest reads school_digests) and mark handled every message the run read,
-- in one transaction. "What the run read" is a cutoff, not a list of ids: the
-- Symphony tool returns messages in stored order (created_at, id) and hands
-- back the last one, so every unhandled message at or before it was read.
-- The household is the cutoff message's own. Nothing marked = nothing saved:
-- the call fails and the next run reads the same messages again; the
-- homework/notice tools dedupe.
create or replace function public.finish_school_digest(
  p_digest_date date,
  p_date_label text,
  p_sections jsonb,
  p_to_do_count integer,
  p_until_created_at timestamptz,
  p_until_id uuid
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_household uuid;
  v_id uuid;
  v_marked integer;
begin
  select household_id into v_household from public.school_feed_messages where id = p_until_id;
  if v_household is null or not public.school_mail_can_review(v_household) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.school_feed_messages set handled_at = now()
    where household_id = v_household and handled_at is null
      and (created_at, id) <= (p_until_created_at, p_until_id);
  get diagnostics v_marked = row_count;
  if v_marked = 0 then
    raise exception 'nothing to mark: these messages were already handled' using errcode = 'P0002';
  end if;
  insert into public.school_digests (household_id, user_id, digest_date, date_label, sections, to_do_count)
    values (v_household, auth.uid(), p_digest_date, p_date_label, coalesce(p_sections, '[]'::jsonb), coalesce(p_to_do_count, 0))
    returning id into v_id;
  return jsonb_build_object('digest_id', v_id, 'marked', v_marked);
end;
$$;
revoke all on function public.finish_school_digest(date, text, jsonb, integer, timestamptz, uuid) from public, anon;
grant execute on function public.finish_school_digest(date, text, jsonb, integer, timestamptz, uuid) to authenticated;

notify pgrst, 'reload schema';
