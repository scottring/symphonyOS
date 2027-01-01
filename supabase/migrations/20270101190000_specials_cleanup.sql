-- Specials come off the shared calendar on no-school days (Scott, 2027-01-01:
-- Fantastical listed "Ella: PE" during winter break). An hourly job reads the
-- one calendar named in the SPECIALS_CLEANUP_CALENDAR_ID secret and removes
-- those days of the repeating specials. This table remembers what it removed,
-- so a special returns if its closure is taken off, and one a person puts
-- back is left alone. Only the job reads or writes it.

create table if not exists public.specials_removed (
  calendar_id text not null,
  event_id text not null,
  day date not null,
  title text not null,
  reason text not null,
  removed_at timestamptz not null default now(),
  restored_at timestamptz,
  primary key (calendar_id, event_id)
);
alter table public.specials_removed enable row level security;
revoke all on public.specials_removed from anon, authenticated;
grant select, insert, update, delete on public.specials_removed to service_role;

create extension if not exists pg_net with schema extensions;

create or replace function specials_cleanup()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  service_role_key text;
begin
  -- The key lives in Vault (managed Postgres denies custom GUCs); the GUC is
  -- only a local-stack fallback. Same as supernote_poll.
  begin
    select decrypted_secret into service_role_key
    from vault.decrypted_secrets where name = 'service_role_key' limit 1;
  exception when others then
    service_role_key := null;
  end;
  if service_role_key is null then
    service_role_key := current_setting('app.settings.service_role_key', true);
  end if;
  if service_role_key is null then
    raise notice 'specials_cleanup: no service key in vault or settings; skipping';
    return;
  end if;

  perform net.http_post(
    url := 'https://mwadppyrqzuzgstmwpuy.supabase.co/functions/v1/specials-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_role_key
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;

revoke execute on function specials_cleanup() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('specials-cleanup')
  where exists (select 1 from cron.job where jobname = 'specials-cleanup');
exception when others then null;
end;
$$;

do $$
begin
  -- Hourly, so a snow day added in the morning clears within the hour.
  perform cron.schedule('specials-cleanup', '7 * * * *', 'select specials_cleanup();');
exception when others then
  raise notice 'pg_cron not available; specials-cleanup not scheduled.';
end;
$$;
