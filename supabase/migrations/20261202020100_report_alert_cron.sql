-- #104 safety net: every 5 minutes, if a report has not been emailed yet, wake the report-alert Edge
-- Function with {"drain": true}. The app also wakes it right after a report, so this only catches
-- reports that did not go through then (offline, email service down, key not set yet).
-- The URL is registered by the function itself (public.register_report_alert_url).
-- Skipped by the PGlite DB tests (*_cron.sql): pg_net and pg_cron aren't available there.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function private.wake_report_alert()
returns void language plpgsql security definer set search_path = '' as $$
declare u text;
begin
  select value into u from private.server_config where key = 'report_alert_url';
  if u is null or not private.has_due_report_alerts() then return; end if;
  perform net.http_post(url := u, body := '{"drain": true}'::jsonb,
                        headers := '{"Content-Type": "application/json"}'::jsonb,
                        timeout_milliseconds := 5000);
end $$;
revoke all on function private.wake_report_alert() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'report-alert-drain') then
    perform cron.unschedule('report-alert-drain');
  end if;
end $$;
select cron.schedule('report-alert-drain', '*/5 * * * *', $$ select private.wake_report_alert(); $$);
