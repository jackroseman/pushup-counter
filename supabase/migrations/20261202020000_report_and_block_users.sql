-- #104 / RFC 0010: report a person, review reports, and keep removed accounts from returning.
-- Apple Guideline 1.2 asks for a way to report, a way to block, timely responses, and contact info.
-- Block already exists (block_user). This adds the rest, with every rule in the database.
--
--   public.report_user(...)           what a signed-in person calls. Checks the person, the reason, and
--                                     the daily limit, and stores a snapshot of the name.
--   private.user_reports              the reports. Nobody reads them through the app.
--   private.report_queue              open reports, oldest first. This is what the reviewer reads.
--   private.resolve_report(...)       Dismiss, Reset name, or Remove. Run as the database owner (SQL
--                                     editor or the project's SQL tool). Never granted to app roles.
--   private.banned_identities         Apple IDs of removed accounts. A new profile for one is refused.
--   lease/settle/register_report_alert*  the email alert queue, drained by the report-alert Edge Function.
--
-- The reviewer is told about a new report by email (the report-alert function), not a push. The
-- recipient and the email service key are Edge Function secrets, so this repo names no address
-- for alerts. The public support address is the contact the app shows in Settings.

-- -------------------------------------------------------------------------------------
-- Settings the app and the RPC read. Older builds ignore the key.
-- -------------------------------------------------------------------------------------
insert into public.app_settings (key, value, description) values
  ('report_settings', $json${
    "reasons": [
      {"key": "offensive_name", "label": "Offensive or inappropriate name"},
      {"key": "harassment", "label": "Harassment or bullying"},
      {"key": "spam", "label": "Spam or a fake account"},
      {"key": "other", "label": "Something else"}
    ],
    "per_day": 20,
    "review_hours": 24,
    "support_email": "jackroseman33@yahoo.com"
  }$json$::jsonb,
   'Reporting people: the reason list (key and label), reports per person per 24 h, the review promise in hours, and the public support address.')
on conflict (key) do nothing;

-- -------------------------------------------------------------------------------------
-- Reports. The reporter and the reported person are set to null if their account goes, and the
-- report stays, with the name as the reporter saw it.
-- -------------------------------------------------------------------------------------
create table private.user_reports (
  id                    bigint generated always as identity primary key,
  reporter_id           uuid references public.profiles (id) on delete set null,
  reported_id           uuid references public.profiles (id) on delete set null,
  reported_username     text not null,
  reported_display_name text,
  reason                text not null check (reason ~ '^[a-z_]{1,40}$'),
  context               text not null check (context in ('profile', 'request', 'search', 'challenge', 'invite_link')),
  challenge_id          uuid references public.challenges (id) on delete set null,
  status                text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  action                text check (action in ('reset_name', 'remove')),
  resolution_note       text,
  created_at            timestamptz not null default now(),
  resolved_at           timestamptz,
  alerted_at            timestamptz,
  alert_attempts        integer not null default 0,
  alert_leased_until    timestamptz,
  check ((status = 'open') = (resolved_at is null)),
  check ((status = 'actioned') = (action is not null))
);
create index user_reports_reporter_idx on private.user_reports (reporter_id, created_at desc);
create index user_reports_reported_idx on private.user_reports (reported_id, status);
create index user_reports_challenge_idx on private.user_reports (challenge_id);
-- One open report per person, per target, per reason. A retry after a dropped connection is a no-op.
create unique index user_reports_open_once_idx on private.user_reports (reporter_id, reported_id, reason)
  where status = 'open';
-- The alert queue only looks at reports nobody has been told about.
create index user_reports_unalerted_idx on private.user_reports (id) where alerted_at is null;
alter table private.user_reports enable row level security;
revoke all on private.user_reports from public, anon, authenticated;

-- Apple IDs of removed accounts.
create table private.banned_identities (
  provider  text not null,
  subject   text not null check (subject <> ''),
  banned_at timestamptz not null default now(),
  primary key (provider, subject)
);
alter table private.banned_identities enable row level security;
revoke all on private.banned_identities from public, anon, authenticated;

-- -------------------------------------------------------------------------------------
-- A new profile for a banned Apple ID is refused. The person can still sign in with Apple, but
-- cannot pick a username, so they never appear to anyone.
-- -------------------------------------------------------------------------------------
create or replace function private.tg_profiles_banned_identity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1
      from auth.identities i
      join private.banned_identities b
        on b.provider = i.provider
       and b.subject = coalesce(i.identity_data ->> 'sub', i.provider_id)
     where i.user_id = new.id
  ) then
    raise exception 'This account can''t be used.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.tg_profiles_banned_identity() from public, anon, authenticated;

drop trigger if exists profiles_banned_identity on public.profiles;
create trigger profiles_banned_identity before insert on public.profiles
  for each row execute function private.tg_profiles_banned_identity();

-- -------------------------------------------------------------------------------------
-- Reporting.
-- -------------------------------------------------------------------------------------
create or replace function private.report_setting_int(p_key text, p_default integer)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select case when jsonb_typeof(value -> p_key) = 'number' then greatest((value ->> p_key)::numeric, 0)::integer end
       from public.app_settings where key = 'report_settings'),
    p_default);
$$;
revoke all on function private.report_setting_int(text, integer) from public, anon, authenticated;

create or replace function public.report_user(
  p_user uuid, p_reason text, p_context text, p_challenge uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.me();
  v_target public.profiles;
  v_reasons jsonb := coalesce(public.setting('report_settings') -> 'reasons', '[]'::jsonb);
begin
  if not exists (select 1 from public.profiles where id = v_me) then raise exception 'pick a username first'; end if;
  if p_user is null then raise exception 'user not found'; end if;
  if p_user = v_me then raise exception 'that is you'; end if;
  select * into v_target from public.profiles where id = p_user;
  if v_target.id is null then raise exception 'user not found'; end if;
  if jsonb_typeof(v_reasons) <> 'array'
     or not exists (select 1 from jsonb_array_elements(v_reasons) r where r ->> 'key' = p_reason) then
    raise exception 'unknown reason';
  end if;
  if p_context is null or p_context not in ('profile', 'request', 'search', 'challenge', 'invite_link') then
    raise exception 'unknown context';
  end if;

  -- A retry of a report that is already open does nothing, so it is never refused by the limit.
  if exists (select 1 from private.user_reports
              where reporter_id = v_me and reported_id = p_user and reason = p_reason and status = 'open') then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('report_user:' || v_me::text, 0));
  if (select count(*) from private.user_reports
       where reporter_id = v_me and created_at > now() - interval '1 day')
     >= private.report_setting_int('per_day', 20) then
    raise exception 'too many reports today';
  end if;

  insert into private.user_reports
    (reporter_id, reported_id, reported_username, reported_display_name, reason, context, challenge_id)
  values
    (v_me, p_user, v_target.username::text, v_target.display_name, p_reason, p_context,
     (select c.id from public.challenges c where c.id = p_challenge))
  on conflict do nothing;
end $$;
revoke execute on function public.report_user(uuid, text, text, uuid) from public, anon;
grant execute on function public.report_user(uuid, text, text, uuid) to authenticated;

-- The challenge invite preview is readable by anyone with the link, so it does not carry the
-- creator's id. A signed-in person who wants to report or block the creator asks for it here.
create or replace function public.invite_creator(p_token text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := private.me();
  v_creator uuid;
begin
  select c.created_by into v_creator
    from public.challenge_invite_links l
    join public.challenges c on c.id = l.challenge_id
   where l.token = lower(coalesce(p_token, ''));
  if v_creator is null or not exists (select 1 from public.profiles where id = v_creator) then
    raise exception 'invite not found';
  end if;
  if v_creator = v_me then raise exception 'that is you'; end if;
  return v_creator;
end $$;
revoke execute on function public.invite_creator(text) from public, anon;
grant execute on function public.invite_creator(text) to authenticated;

-- -------------------------------------------------------------------------------------
-- The reviewer's list. Not exposed to the Data API.
-- -------------------------------------------------------------------------------------
create or replace view private.report_queue with (security_invoker = true) as
select r.id,
       r.created_at,
       r.reason,
       r.context,
       r.challenge_id,
       rp.username::text as reporter_username,
       r.reported_id,
       r.reported_username,
       r.reported_display_name,
       p.username::text as current_username,
       p.display_name   as current_display_name,
       (select count(*) from private.user_reports o
         where o.reported_id = r.reported_id and o.status = 'open' and o.id <> r.id)::integer as other_open_reports
  from private.user_reports r
  left join public.profiles rp on rp.id = r.reporter_id
  left join public.profiles p on p.id = r.reported_id
 where r.status = 'open'
 order by r.created_at, r.id;
revoke all on private.report_queue from public, anon, authenticated;

-- -------------------------------------------------------------------------------------
-- Review actions. The person who reviews is never an app user: this runs as the database owner.
--   dismiss     closes this report. Nothing else changes.
--   reset_name  clears the display name, gives the person a neutral generated username, and closes
--               every open report on them.
--   remove      adds their Apple ID to private.banned_identities, deletes the account the way Delete
--               account does (the Apple token is queued for revocation by the existing trigger), and
--               closes every open report on them.
-- -------------------------------------------------------------------------------------
create or replace function private.resolve_report(p_report bigint, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r private.user_reports;
  v_try integer := 0;
  v_name text;
begin
  if p_action not in ('dismiss', 'reset_name', 'remove') then raise exception 'unknown action'; end if;
  select * into r from private.user_reports where id = p_report for update;
  if r.id is null then raise exception 'report not found'; end if;
  if r.status <> 'open' then raise exception 'report already closed'; end if;

  if p_action = 'dismiss' then
    update private.user_reports
       set status = 'dismissed', resolved_at = now(), resolution_note = nullif(btrim(p_note), '')
     where id = r.id;
    return;
  end if;

  if r.reported_id is null or not exists (select 1 from public.profiles where id = r.reported_id) then
    raise exception 'account already deleted';
  end if;

  -- Close the reports first: deleting the account sets reported_id to null on them.
  update private.user_reports
     set status = 'actioned', action = p_action, resolved_at = now(), resolution_note = nullif(btrim(p_note), '')
   where reported_id = r.reported_id and status = 'open';

  if p_action = 'reset_name' then
    -- Hex digits only, so a generated name never reads as a blocked word. A rare clash with an
    -- existing username or the name filter just draws again.
    loop
      v_try := v_try + 1;
      v_name := 'player_' || substr(md5(random()::text || clock_timestamp()::text || r.reported_id::text), 1, 6);
      begin
        update public.profiles set username = v_name, display_name = null where id = r.reported_id;
        exit;
      exception when unique_violation or check_violation then
        if v_try >= 10 then raise; end if;
      end;
    end loop;
  else
    insert into private.banned_identities (provider, subject)
    select i.provider, coalesce(i.identity_data ->> 'sub', i.provider_id)
      from auth.identities i
     where i.user_id = r.reported_id and i.provider = 'apple'
       and coalesce(i.identity_data ->> 'sub', i.provider_id) is not null
    on conflict do nothing;
    delete from auth.users where id = r.reported_id;
  end if;
end $$;
revoke all on function private.resolve_report(bigint, text, text) from public, anon, authenticated;

-- -------------------------------------------------------------------------------------
-- Email alert queue. The report-alert Edge Function leases unalerted reports, emails them, and
-- settles them, the same shape as the Apple token revocation queue (#107). Only the service role
-- may call these. A report keeps being retried with a backoff until an email goes out or 20 tries.
-- -------------------------------------------------------------------------------------
create or replace function public.lease_report_alerts(p_limit integer default 20)
returns table(id bigint, created_at timestamptz, reason text, reason_label text, context text,
              reporter_username text, reported_username text, reported_display_name text,
              other_open_reports integer)
language plpgsql security definer set search_path = '' as $$
begin
  return query
    with picked as (
      select r.id from private.user_reports r
       where r.alerted_at is null and r.alert_attempts < 20
         and (r.alert_leased_until is null or r.alert_leased_until <= now())
       order by r.id
       limit least(greatest(coalesce(p_limit, 20), 1), 50)
       for update skip locked
    ), leased as (
      update private.user_reports r
         set alert_leased_until = now() + interval '10 minutes', alert_attempts = r.alert_attempts + 1
        from picked
       where r.id = picked.id
      returning r.*
    )
    select l.id, l.created_at, l.reason,
           coalesce((select e ->> 'label' from jsonb_array_elements(coalesce(public.setting('report_settings') -> 'reasons', '[]'::jsonb)) e
                      where e ->> 'key' = l.reason limit 1), l.reason),
           l.context,
           coalesce((select p.username::text from public.profiles p where p.id = l.reporter_id), '(deleted)'),
           l.reported_username, l.reported_display_name,
           (select count(*) from private.user_reports o
             where o.reported_id = l.reported_id and o.status = 'open' and o.id <> l.id)::integer
      from leased l
     order by l.id;
end $$;
revoke execute on function public.lease_report_alerts(integer) from public, anon, authenticated;
grant execute on function public.lease_report_alerts(integer) to service_role;

-- Sent reports are marked. Failed ones wait attempts x 10 minutes (up to 6 hours) before retrying.
create or replace function public.settle_report_alerts(p_sent bigint[], p_failed bigint[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.user_reports r
     set alerted_at = now(), alert_leased_until = null
   where r.id = any (coalesce(p_sent, '{}')) and r.alerted_at is null;
  update private.user_reports r
     set alert_leased_until = now() + make_interval(mins => least(r.alert_attempts * 10, 360))
   where r.id = any (coalesce(p_failed, '{}')) and r.alerted_at is null;
end $$;
revoke execute on function public.settle_report_alerts(bigint[], bigint[]) from public, anon, authenticated;
grant execute on function public.settle_report_alerts(bigint[], bigint[]) to service_role;

-- The report-alert function registers its own URL so the cron safety net can wake it.
create or replace function public.register_report_alert_url(p_url text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_url is null or p_url !~ '^https://[^\s]+$' then raise exception 'invalid url'; end if;
  insert into private.server_config (key, value) values ('report_alert_url', p_url)
  on conflict (key) do update set value = excluded.value, updated_at = now()
    where private.server_config.value is distinct from excluded.value;
end $$;
revoke execute on function public.register_report_alert_url(text) from public, anon, authenticated;
grant execute on function public.register_report_alert_url(text) to service_role;

create or replace function private.has_due_report_alerts()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.user_reports r
                  where r.alerted_at is null and r.alert_attempts < 20
                    and (r.alert_leased_until is null or r.alert_leased_until <= now()));
$$;
revoke all on function private.has_due_report_alerts() from public, anon, authenticated;
