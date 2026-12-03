-- #107 safety net: every 10 minutes, if a revocation is due, wake the apple-token Edge
-- Function with {"drain": true}. The app also wakes it right after Delete account, so this
-- only catches revocations that did not go through then (offline, Apple down, no key yet).
-- The URL is registered by the function itself (public.register_apple_token_url).
-- Skipped by the PGlite DB tests (*_cron.sql): pg_net and pg_cron aren't available there.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function private.wake_apple_token()
returns void language plpgsql security definer set search_path = '' as $$
declare u text;
begin
  select value into u from private.server_config where key = 'apple_token_url';
  if u is null or not private.has_due_apple_revocations() then return; end if;
  perform net.http_post(url := u, body := '{"drain": true}'::jsonb,
                        headers := '{"Content-Type": "application/json"}'::jsonb,
                        timeout_milliseconds := 5000);
end $$;
revoke all on function private.wake_apple_token() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'apple-token-drain') then
    perform cron.unschedule('apple-token-drain');
  end if;
end $$;
select cron.schedule('apple-token-drain', '*/10 * * * *', $$ select private.wake_apple_token(); $$);
