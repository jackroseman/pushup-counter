-- RFC 0013: once a day, delete set rejections that were dismissed more than 90 days ago.
-- Skipped by the PGlite DB tests (*_cron.sql): pg_cron isn't available there. The function it calls is tested.
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'set-rejections-purge') then
    perform cron.unschedule('set-rejections-purge');
  end if;
end $$;
select cron.schedule('set-rejections-purge', '17 4 * * *', $$ select private.purge_dismissed_set_rejections(); $$);
