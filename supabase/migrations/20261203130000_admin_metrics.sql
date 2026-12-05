-- RFC 0014 (admin dashboard), part 2: the metric functions behind the dashboard sections.
--   admin.daily(p_days)        per New York day: active users, sets, reps, new users
--   admin.retention()          of the people who signed up on a day, how many logged a set exactly 1, 7 and 30 days later
--   admin.challenges(p_days)   challenges created and completed per day, invite acceptance, average participants
--   admin.notifications()      users with push on or off, counted from the push tokens, never returning one
--   admin.sync_health(p_days)  RFC 0013 set sync: first-try success, wait time, attempts, refusals by reason, by app version
-- Each one is SECURITY DEFINER, starts with the private.is_admin() gate, and is granted to the admin role only
-- (the guard in supabase/tests/admin.mjs enforces all of that). The page only displays what these return.
--
-- The rules every metric shares live in three small private helpers, so they cannot drift apart:
--   private.admin_zone()      the zone days are counted in
--   private.admin_today()     today in that zone
--   private.admin_set_days()  one row per stored set: who, which day, and the counted reps the app shows
-- admin.overview (part 1) is replaced to use them. Its output is unchanged.
--
-- Additive: new functions, plus the overview body now reading the helpers. No grant on an existing app object changes.

create or replace function private.admin_zone()
returns text language sql immutable set search_path = '' as $$ select 'America/New_York'::text $$;

create or replace function private.admin_today()
returns date language sql stable set search_path = '' as $$ select (now() at time zone private.admin_zone())::date $$;

-- A set is logged on the day it started, in the admin zone. Reps are the counted reps (good or better and
-- plausible). Deleted accounts take their sets with them, and deleted sets are gone from public.sets.
create or replace function private.admin_set_days()
returns table (user_id uuid, day date, reps integer)
language sql stable security definer set search_path = '' as $$
  select s.user_id, (s.started_at at time zone private.admin_zone())::date, m.good_or_better_reps::integer
    from public.sets s
    join public.set_metrics m on m.set_id = s.id
$$;

revoke all on function private.admin_zone(), private.admin_today(), private.admin_set_days()
  from public, anon, authenticated, admin;

-- Part 1's overview, now reading the shared helpers. Same numbers as before.
create or replace function admin.overview(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone   text := private.admin_zone();
  v_days   integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today  date := private.admin_today();
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  with day_sets as (select * from private.admin_set_days())
  select jsonb_build_object(
    'as_of',          v_today,
    'time_zone',      v_zone,
    'days',           v_days,
    'total_users',    (select count(*) from public.profiles),
    'new_users_week', (select count(*) from public.profiles p
                        where (p.created_at at time zone v_zone)::date > v_today - 7),
    'new_users',      (select count(*) from public.profiles p
                        where (p.created_at at time zone v_zone)::date > v_today - v_days),
    'active_today',   (select count(distinct user_id) from day_sets where day = v_today),
    'active_week',    (select count(distinct user_id) from day_sets where day > v_today - 7),
    'active_month',   (select count(distinct user_id) from day_sets where day > v_today - 30),
    'sets_total',     (select count(*) from day_sets),
    'reps_total',     (select coalesce(sum(reps), 0) from day_sets),
    'sets_today',     (select count(*) from day_sets where day = v_today),
    'reps_today',     (select coalesce(sum(reps), 0) from day_sets where day = v_today),
    'sets',           (select count(*) from day_sets where day > v_today - v_days),
    'reps',           (select coalesce(sum(reps), 0) from day_sets where day > v_today - v_days)
  ) into v_result;
  return v_result;
end
$$;

-- admin.daily: the last p_days New York days up to and including today, oldest first. Days with nothing
-- show zeros. A user is active on a day when they logged at least one set that day, counted once.
create or replace function admin.daily(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone  text := private.admin_zone();
  v_days  integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today date := private.admin_today();
  v_rows  jsonb;
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  with d as (select v_today - g as day from generate_series(0, v_days - 1) g),
  sets_by_day as (
    select day, count(distinct user_id) as active_users, count(*) as sets, coalesce(sum(reps), 0) as reps
      from private.admin_set_days() where day > v_today - v_days group by day),
  new_by_day as (
    select (p.created_at at time zone v_zone)::date as day, count(*) as new_users
      from public.profiles p where (p.created_at at time zone v_zone)::date > v_today - v_days group by 1)
  select coalesce(jsonb_agg(jsonb_build_object(
           'day', d.day,
           'active_users', coalesce(s.active_users, 0),
           'sets', coalesce(s.sets, 0),
           'reps', coalesce(s.reps, 0),
           'new_users', coalesce(n.new_users, 0)) order by d.day), '[]'::jsonb)
    into v_rows
    from d
    left join sets_by_day s on s.day = d.day
    left join new_by_day n on n.day = d.day;

  return jsonb_build_object('time_zone', v_zone, 'days', v_days, 'from', v_today - (v_days - 1), 'to', v_today, 'rows', v_rows);
end
$$;

-- admin.retention: Day 1, Day 7 and Day 30. Of the people who signed up on a day, how many logged a set exactly
-- that many days later. A cohort only counts once that later day is over, so a number is never understated by a
-- day still in progress. The counts come with the percent because the groups are tiny. Cohorts for the last 90
-- signup days are listed too; a null means that day has not finished yet.
create or replace function admin.retention()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone   text := private.admin_zone();
  v_today  date := private.admin_today();
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  with active as materialized (select distinct user_id, day from private.admin_set_days()),
  who as (
    select p.id, (p.created_at at time zone v_zone)::date as signup,
           n.n as n,
           (n.n + (p.created_at at time zone v_zone)::date) < v_today as measurable,
           exists (select 1 from active a where a.user_id = p.id
                    and a.day = (p.created_at at time zone v_zone)::date + n.n) as came_back
      from public.profiles p
     cross join (values (1), (7), (30)) n (n)),
  overall as (
    select n,
           count(*) filter (where measurable) as eligible,
           count(*) filter (where measurable and came_back) as retained
      from who group by n),
  cohorts as (
    select signup,
           count(distinct id) as size,
           count(*) filter (where n = 1 and measurable and came_back) as d1,
           bool_or(measurable) filter (where n = 1) as m1,
           count(*) filter (where n = 7 and measurable and came_back) as d7,
           bool_or(measurable) filter (where n = 7) as m7,
           count(*) filter (where n = 30 and measurable and came_back) as d30,
           bool_or(measurable) filter (where n = 30) as m30
      from who where signup > v_today - 90 group by signup)
  select jsonb_build_object(
    'time_zone', v_zone,
    'as_of', v_today,
    'day1',  (select jsonb_build_object('eligible', o.eligible, 'retained', o.retained,
                'percent', case when o.eligible > 0 then round(100.0 * o.retained / o.eligible, 1) end) from overall o where o.n = 1),
    'day7',  (select jsonb_build_object('eligible', o.eligible, 'retained', o.retained,
                'percent', case when o.eligible > 0 then round(100.0 * o.retained / o.eligible, 1) end) from overall o where o.n = 7),
    'day30', (select jsonb_build_object('eligible', o.eligible, 'retained', o.retained,
                'percent', case when o.eligible > 0 then round(100.0 * o.retained / o.eligible, 1) end) from overall o where o.n = 30),
    'cohorts', coalesce((select jsonb_agg(jsonb_build_object(
                  'signup_day', c.signup, 'size', c.size,
                  'day1', case when c.m1 then c.d1 end,
                  'day7', case when c.m7 then c.d7 end,
                  'day30', case when c.m30 then c.d30 end) order by c.signup) from cohorts c), '[]'::jsonb)
  ) into v_result;
  return v_result;
end
$$;

-- admin.challenges: challenges created and completed per New York day for the last p_days days, plus totals for
-- the range. An invite is a participant row for someone other than the creator, dated when they were invited
-- (link joins included). Accepted means they said yes, even if they forfeited later. The acceptance rate is
-- accepted out of invited. Average participants is accepted people (creator included) per challenge created in
-- the range.
create or replace function admin.challenges(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone   text := private.admin_zone();
  v_days   integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today  date := private.admin_today();
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  with d as (select v_today - g as day from generate_series(0, v_days - 1) g),
  made as (
    select (c.created_at at time zone v_zone)::date as day, count(*) as n
      from public.challenges c where (c.created_at at time zone v_zone)::date > v_today - v_days group by 1),
  done as (
    select (c.finished_at at time zone v_zone)::date as day, count(*) as n
      from public.challenges c
     where c.status = 'completed' and (c.finished_at at time zone v_zone)::date > v_today - v_days group by 1),
  invites as (
    select p.status in ('accepted', 'forfeited') as accepted
      from public.challenge_participants p
      join public.challenges c on c.id = p.challenge_id
     where p.user_id is distinct from c.created_by
       and (p.invited_at at time zone v_zone)::date > v_today - v_days),
  sizes as (
    select c.id, count(*) filter (where p.status in ('accepted', 'forfeited')) as people
      from public.challenges c
      left join public.challenge_participants p on p.challenge_id = c.id
     where (c.created_at at time zone v_zone)::date > v_today - v_days
     group by c.id)
  select jsonb_build_object(
    'time_zone', v_zone, 'days', v_days, 'from', v_today - (v_days - 1), 'to', v_today,
    'created',   (select coalesce(sum(n), 0) from made),
    'completed', (select coalesce(sum(n), 0) from done),
    'invites_sent',     (select count(*) from invites),
    'invites_accepted', (select count(*) from invites where accepted),
    'acceptance_percent', (select case when count(*) > 0 then round(100.0 * count(*) filter (where accepted) / count(*), 1) end from invites),
    'average_participants', (select round(avg(people), 1) from sizes),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
                'day', d.day, 'created', coalesce(m.n, 0), 'completed', coalesce(x.n, 0)) order by d.day)
              from d left join made m on m.day = d.day left join done x on x.day = d.day), '[]'::jsonb)
  ) into v_result;
  return v_result;
end
$$;

-- admin.notifications: users with push on (at least one token that has not been disabled) and off. Counts only.
create or replace function admin.notifications()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_total integer;
  v_on    integer;
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select count(*) into v_total from public.profiles;
  select count(distinct d.user_id) into v_on
    from public.devices d
    join public.push_tokens t on t.device_id = d.id and t.disabled_at is null;

  return jsonb_build_object(
    'total_users', v_total,
    'push_on', v_on,
    'push_off', v_total - v_on,
    'percent_on', case when v_total > 0 then round(100.0 * v_on / v_total, 1) end);
end
$$;

-- admin.sync_health: how well sets reach the server (RFC 0013), for the last p_days New York days.
--   Accepted sets are dated by when the server received them, refusals by when they were last refused.
--   First try: the set arrived on the phone's first attempt. Only builds that report attempts are counted
--   (older builds send none), so the percent is out of those.
--   Wait: from when the phone queued the set (or the set's end, for older builds) to when the server got it.
--   The server cannot see a set that has not arrived, so sets still waiting on a phone are not counted here.
--   What it can see is refused sets that nobody has dismissed yet, and sets that arrived late.
create or replace function admin.sync_health(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone   text := private.admin_zone();
  v_days   integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today  date := private.admin_today();
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  with acc as (
    select coalesce(s.app_version, 'unknown') as version, s.upload_attempts as attempts,
           greatest(extract(epoch from s.received_at - coalesce(s.queued_at, s.ended_at)), 0) as wait_s
      from public.sets s
     where (s.received_at at time zone v_zone)::date > v_today - v_days),
  rej as (
    select coalesce(r.app_version, 'unknown') as version, r.reason_code, r.dismissed_at
      from public.set_rejections r
     where (r.created_at at time zone v_zone)::date > v_today - v_days),
  per_version as (
    select version,
           count(*) as accepted,
           count(*) filter (where attempts = 1) as first_try,
           count(attempts) as reported,
           0 as rejected
      from acc group by version
    union all
    select version, 0, 0, 0, count(*) from rej group by version),
  by_version as (
    select version, sum(accepted) as accepted, sum(first_try) as first_try, sum(reported) as reported, sum(rejected) as rejected
      from per_version group by version)
  select jsonb_build_object(
    'time_zone', v_zone, 'days', v_days, 'from', v_today - (v_days - 1), 'to', v_today,
    'accepted',     (select count(*) from acc),
    'first_try',    (select count(*) from acc where attempts = 1),
    'reported_attempts', (select count(attempts) from acc),
    'first_try_percent', (select case when count(attempts) > 0 then round(100.0 * count(*) filter (where attempts = 1) / count(attempts), 1) end from acc),
    'average_attempts',  (select round(avg(attempts), 1) from acc),
    'wait_median_s',  (select round((percentile_cont(0.5) within group (order by wait_s))::numeric, 0) from acc),
    'wait_slowest_s', (select round(max(wait_s)::numeric, 0) from acc),
    'arrived_over_1h', (select count(*) from acc where wait_s >= 3600),
    'rejected',      (select count(*) from rej),
    'rejected_open', (select count(*) from rej where dismissed_at is null),
    'rejected_by_reason', coalesce((select jsonb_agg(jsonb_build_object('reason', reason_code, 'sets', n) order by n desc, reason_code)
                            from (select reason_code, count(*) as n from rej group by reason_code) r), '[]'::jsonb),
    'by_app_version', coalesce((select jsonb_agg(jsonb_build_object(
                          'app_version', version, 'accepted', accepted, 'first_try', first_try,
                          'reported_attempts', reported, 'rejected', rejected) order by version)
                        from by_version), '[]'::jsonb)
  ) into v_result;
  return v_result;
end
$$;

revoke all on function admin.daily(integer), admin.retention(), admin.challenges(integer), admin.notifications(), admin.sync_health(integer)
  from public, anon, authenticated;
grant execute on function admin.daily(integer), admin.retention(), admin.challenges(integer), admin.notifications(), admin.sync_health(integer)
  to admin;
