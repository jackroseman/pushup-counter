-- Progress comes from the database (PR A of the "backend holds the opinions" work).
--
-- The phone used to keep its own copy of the progress rules (streaks, records, milestones, goal days,
-- the week strip, the celebration after a set) and recomputed them whenever a set had not uploaded yet.
-- Now one set of functions decides all of it:
--   * my_progress_v2(p_pending)       the Today and You numbers, with sets that have not uploaded yet folded in
--   * my_set_celebration(id, pending) which badge a set earns, by comparing the numbers with and without it
--   * my_progress()                   unchanged for builds that already ship (same document, same fields)
--
-- A pending set is a set saved on this phone that the server has not stored. The phone sends
-- {clientSetId, startedAt (ms), timeZone, countedReps}. The server ignores any id it already stores or
-- has deleted, treats the set as received now (so the 60-day streak rule applies to it exactly as it will
-- after upload), and never trusts a malformed row. Nothing is written.
--
-- All functions are security invoker: the sets policy is the privacy boundary, as in my_progress.

-- Is this a time zone Postgres knows? Keeps one bad phone value from failing the whole request.
create or replace function private.valid_zone(p_zone text)
returns boolean language plpgsql stable set search_path = public as $$
begin
  if p_zone is null or btrim(p_zone) = '' then return false; end if;
  perform now() at time zone p_zone;
  return true;
exception when others then
  return false;
end $$;

-- Every set that counts for the caller: stored sets plus the pending ones, minus p_exclude.
create or replace function private.effective_sets(p_pending jsonb, p_exclude text default null)
returns table (client_set_id text, started_at timestamptz, received_at timestamptz, local_date date, counted_reps integer, pending boolean, zone text)
language plpgsql stable security invoker set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_zone text;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  select coalesce(nullif(btrim(time_zone), ''), 'UTC') into v_zone from public.profiles where id = v_user;
  if p_pending is null or jsonb_typeof(p_pending) <> 'array' then p_pending := '[]'::jsonb; end if;
  -- The phone keeps its last 200 sets, so it can never have more than that waiting.
  if jsonb_array_length(p_pending) > 200 then
    raise exception 'too many pending sets' using errcode = '22023';
  end if;

  return query
  select s.client_set_id,
         s.started_at,
         s.received_at,
         (s.started_at at time zone s.recorded_time_zone)::date,
         m.good_or_better_reps::integer,
         false,
         s.recorded_time_zone
  from public.sets s
  join public.set_metrics m on m.set_id = s.id
  where s.user_id = v_user
    and s.client_set_id is distinct from p_exclude
  union all
  select p.id,
         p.started,
         now(),
         (p.started at time zone case when private.valid_zone(p.zone) then p.zone else v_zone end)::date,
         p.reps,
         true,
         case when private.valid_zone(p.zone) then p.zone else v_zone end
  from (
    select distinct on (x->>'clientSetId')
           x->>'clientSetId' as id,
           to_timestamp((x->>'startedAt')::double precision / 1000) as started,
           x->>'timeZone' as zone,
           (x->>'countedReps')::integer as reps
    from jsonb_array_elements(p_pending) x
    where jsonb_typeof(x) = 'object'
      and jsonb_typeof(x->'clientSetId') = 'string'
      and jsonb_typeof(x->'startedAt') = 'number'
      and jsonb_typeof(x->'countedReps') = 'number'
      and (x->>'startedAt')::numeric between 0 and 4102444800000
      and (x->>'countedReps')::numeric between 0 and 100000
      and (x->>'countedReps')::numeric = trunc((x->>'countedReps')::numeric)
    order by x->>'clientSetId'
  ) p
  where p.id is distinct from p_exclude
    and not exists (select 1 from public.sets s where s.user_id = v_user and s.client_set_id = p.id)
    and not exists (select 1 from public.deleted_sets d where d.user_id = v_user and d.client_set_id = p.id);
end $$;

-- The caller's goal on any date, including days still to come this week (goal_for_date stops at today).
create or replace function private.goal_on(p_date date)
returns table (target_reps integer, rest boolean, set_marker integer)
language sql stable security invoker set search_path = public as $$
  select case
           when e.custom_daily_reps is not null then e.custom_daily_reps
           when seg.rest_weekday is not null and extract(isodow from p_date)::integer = seg.rest_weekday then 0
           else seg.daily_target
         end,
         (e.custom_daily_reps is null and seg.rest_weekday is not null and extract(isodow from p_date)::integer = seg.rest_weekday),
         case
           when e.custom_daily_reps is not null then null
           when seg.rest_weekday is not null and extract(isodow from p_date)::integer = seg.rest_weekday then null
           else seg.set_marker
         end
  from public.goal_enrollments e
  left join lateral (
    select s.daily_target, s.rest_weekday, s.set_marker
    from public.program_segments s
    join public.programs pr on pr.id = s.program_id
    where s.program_id = e.program_id
      and (
        ((p_date - e.started_on) + 1) between s.day_from and s.day_to
        or (
          pr.maintains_after
          and ((p_date - e.started_on) + 1) > (select max(day_to) from public.program_segments where program_id = e.program_id)
          and s.day_to = (select max(day_to) from public.program_segments where program_id = e.program_id)
        )
      )
    order by s.segment_index
    limit 1
  ) seg on true
  where e.user_id = auth.uid()
    and e.started_on <= p_date
    and (e.ended_on is null or p_date < e.ended_on)
    and (e.custom_daily_reps is not null or seg.daily_target is not null)
  order by e.started_on desc
  limit 1
$$;

-- The whole Today / You document. p_legacy adds the chart and set lists that builds before this one read.
create or replace function private.progress_doc(p_pending jsonb, p_exclude text, p_legacy boolean)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_user     uuid := auth.uid();
  v_zone     text;
  v_today    date;
  v_backfill integer;
  v_lookback integer;
  v_min_samples integer;
  v_all      jsonb;
  v_streak   jsonb;
  v_goals    jsonb;
  v_anchor   date;
  v_first_set date;
  v_first_goal date;
  v_samples  integer[];
  v_i        integer;
  v_sample_day date;
  v_usual    numeric;
  v_today_reps integer;
  v_target   integer;
  v_rest     boolean;
  v_goal_met boolean;
  v_delta    numeric;
  v_start    date;
  v_date     date;
  v_run      integer;
  v_longest  integer;
  v_current  integer;
  v_met      boolean;
  v_day_rest boolean;
  v_day_target integer;
  v_has_goal boolean;
  v_lifetime integer;
  v_before   integer;
  v_earned   jsonb := '{}'::jsonb;
  rec        record;
  v_open     public.goal_enrollments;
  v_program  public.programs;
  v_seg      public.program_segments;
  v_day_n    integer;
  v_maintaining boolean;
  v_complete boolean;
  v_status   text;
  v_name     text;
  v_detail   text;
  v_week     date;
  v_month    date;
  v_cursor   date;
  v_end_week date;
  v_points   jsonb;
  v_acc      integer;
  v_best_set jsonb;
  v_best_set_id text;
  v_best_day jsonb;
  v_best_week jsonb;
  v_best_month jsonb;
  v_next     jsonb;
  v_strip    jsonb;
  v_marker   integer;
  v_set_count integer;
  v_today_sets integer;
  v_next_target integer;
  v_newest_zone text;
  v_doc      jsonb;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = v_user) then raise exception 'pick a username first'; end if;

  select coalesce(nullif(btrim(time_zone), ''), 'UTC') into v_zone from public.profiles where id = v_user;
  v_today := (now() at time zone v_zone)::date;
  v_backfill := coalesce((public.setting('personal_backfill_days'))::text::integer, 60);
  v_lookback := coalesce((public.setting('usual_weekday')->>'lookback_weeks')::integer, 8);
  v_min_samples := coalesce((public.setting('usual_weekday')->>'min_samples')::integer, 3);

  select coalesce(jsonb_object_agg(local_date::text, counted_reps), '{}'::jsonb)
    into v_all
  from (
    select e.local_date, sum(e.counted_reps)::integer as counted_reps
    from private.effective_sets(p_pending, p_exclude) e
    group by 1
  ) days;

  select coalesce(jsonb_object_agg(local_date::text, counted_reps), '{}'::jsonb)
    into v_streak
  from (
    select e.local_date, sum(e.counted_reps)::integer as counted_reps
    from private.effective_sets(p_pending, p_exclude) e
    where e.started_at <= e.received_at + interval '2 minutes'
      and e.received_at <= e.started_at + make_interval(days => v_backfill)
    group by 1
  ) days;

  select coalesce(jsonb_object_agg(local_date::text, jsonb_build_object('target', target_reps, 'rest', rest)), '{}'::jsonb)
    into v_goals
  from public.goal_for_date
  where user_id = v_user;

  v_today_reps := coalesce((v_all->>v_today::text)::integer, 0);
  v_has_goal := v_goals ? v_today::text;
  v_target := case when v_has_goal then (v_goals->v_today::text->>'target')::integer else null end;
  v_rest := coalesce((v_goals->v_today::text->>'rest')::boolean, false);
  v_goal_met := v_target is not null and v_target > 0 and v_today_reps >= v_target;

  select min(e.local_date), count(*)::integer, count(*) filter (where e.local_date = v_today)::integer
    into v_first_set, v_set_count, v_today_sets
  from private.effective_sets(p_pending, p_exclude) e;
  select min(started_on) into v_first_goal from public.goal_enrollments where user_id = v_user;
  v_anchor := case
    when v_first_set is null then v_first_goal
    when v_first_goal is null then v_first_set
    else least(v_first_set, v_first_goal)
  end;

  v_samples := array[]::integer[];
  if v_anchor is not null then
    for v_i in 1..v_lookback loop
      v_sample_day := v_today - (7 * v_i);
      if v_sample_day >= v_anchor then
        v_samples := v_samples || coalesce((v_all->>v_sample_day::text)::integer, 0);
      end if;
    end loop;
  end if;
  if cardinality(v_samples) >= v_min_samples then
    select percentile_cont(0.5) within group (order by sample) into v_usual from unnest(v_samples) as sample;
    v_delta := v_today_reps - v_usual;
  else
    v_usual := null;
    v_delta := null;
  end if;

  v_current := 0;
  v_longest := 0;
  v_start := v_first_goal;
  if v_start is not null and v_today >= v_start then
    v_run := 0;
    v_date := v_start;
    while v_date <= v_today loop
      v_has_goal := v_goals ? v_date::text;
      v_day_rest := coalesce((v_goals->v_date::text->>'rest')::boolean, false);
      v_day_target := coalesce((v_goals->v_date::text->>'target')::integer, 0);
      v_met := v_has_goal and not v_day_rest and v_day_target > 0
        and coalesce((v_streak->>v_date::text)::integer, 0) >= v_day_target;
      if not v_has_goal then
        v_run := 0;
      elsif v_day_rest then
        null;
      elsif v_met then
        v_run := v_run + 1;
        v_longest := greatest(v_longest, v_run);
      elsif v_date = v_today then
        null;
      else
        v_run := 0;
      end if;
      v_date := v_date + 1;
    end loop;

    v_date := v_today;
    while v_date >= v_start loop
      v_has_goal := v_goals ? v_date::text;
      exit when not v_has_goal;
      v_day_rest := coalesce((v_goals->v_date::text->>'rest')::boolean, false);
      v_day_target := coalesce((v_goals->v_date::text->>'target')::integer, 0);
      v_met := not v_day_rest and v_day_target > 0 and coalesce((v_streak->>v_date::text)::integer, 0) >= v_day_target;
      if v_date = v_today and not v_day_rest and not v_met then
        v_date := v_date - 1;
        continue;
      end if;
      if v_day_rest then
        v_date := v_date - 1;
        continue;
      end if;
      exit when not v_met;
      v_current := v_current + 1;
      v_date := v_date - 1;
    end loop;
  end if;

  v_lifetime := 0;
  for rec in
    select e.counted_reps as counted, e.local_date
    from private.effective_sets(p_pending, p_exclude) e
    order by e.started_at, e.client_set_id
  loop
    v_before := v_lifetime;
    v_lifetime := v_lifetime + rec.counted;
    if v_before < 1000 and v_lifetime >= 1000 and not (v_earned ? '1000') then
      v_earned := v_earned || jsonb_build_object('1000', rec.local_date);
    end if;
    if v_before < 10000 and v_lifetime >= 10000 and not (v_earned ? '10000') then
      v_earned := v_earned || jsonb_build_object('10000', rec.local_date);
    end if;
    if v_before < 100000 and v_lifetime >= 100000 and not (v_earned ? '100000') then
      v_earned := v_earned || jsonb_build_object('100000', rec.local_date);
    end if;
  end loop;

  select jsonb_build_object('reps', e.counted_reps, 'date', e.local_date), e.client_set_id
    into v_best_set, v_best_set_id
  from private.effective_sets(p_pending, p_exclude) e
  where e.counted_reps > 0
  order by e.counted_reps desc, e.local_date, e.started_at, e.client_set_id
  limit 1;

  select jsonb_build_object('reps', d.reps, 'date', d.local_date) into v_best_day
  from (select e.local_date, sum(e.counted_reps)::integer as reps from private.effective_sets(p_pending, p_exclude) e group by 1) d
  where d.reps > 0
  order by d.reps desc, d.local_date limit 1;

  select jsonb_build_object('reps', w.reps, 'date', w.week_start) into v_best_week
  from (
    select (e.local_date - (extract(isodow from e.local_date)::integer - 1))::date as week_start, sum(e.counted_reps)::integer as reps
    from private.effective_sets(p_pending, p_exclude) e group by 1
  ) w
  where w.reps > 0
  order by w.reps desc, w.week_start limit 1;

  select jsonb_build_object('reps', mo.reps, 'date', mo.month_start) into v_best_month
  from (
    select date_trunc('month', e.local_date)::date as month_start, sum(e.counted_reps)::integer as reps
    from private.effective_sets(p_pending, p_exclude) e group by 1
  ) mo
  where mo.reps > 0
  order by mo.reps desc, mo.month_start limit 1;

  select * into v_open from public.goal_enrollments where user_id = v_user and ended_on is null;
  if not found then
    v_status := 'not_started';
    v_name := 'Program';
    v_detail := 'Not started';
  elsif v_open.program_id is null then
    v_status := 'in_progress';
    v_name := 'Custom goal';
    v_detail := v_open.custom_daily_reps::text || ' a day';
  else
    select * into v_program from public.programs where id = v_open.program_id;
    v_complete := false;
    if v_program.completion_rule = 'single_set' then
      select exists (
        select 1
        from private.effective_sets(p_pending, p_exclude) e
        where e.local_date >= v_open.started_on
          and (v_open.ended_on is null or e.local_date < v_open.ended_on)
          and e.counted_reps >= v_program.completion_set_reps
      ) into v_complete;
    else
      v_day_n := (select max(day_to) from public.program_segments where program_id = v_program.id);
      v_complete := v_today > (v_open.started_on + (v_day_n - 1))
        and (v_open.ended_on is null or (v_open.started_on + (v_day_n - 1)) < v_open.ended_on);
    end if;
    if v_complete then
      v_status := 'complete';
      v_name := v_program.name;
      v_detail := 'Complete';
    else
      v_day_n := greatest(1, (v_today - v_open.started_on) + 1);
      select * into v_seg from public.program_segments
       where program_id = v_program.id and v_day_n between day_from and day_to;
      v_maintaining := false;
      if not found and v_program.maintains_after then
        select * into v_seg from public.program_segments
         where program_id = v_program.id
         order by day_to desc limit 1;
        v_maintaining := true;
      end if;
      v_status := 'in_progress';
      v_name := v_program.name;
      if v_seg.program_id is null then
        v_detail := v_program.name;
      else
        v_detail := case when v_maintaining then 'Maintaining' else 'Week ' || v_seg.segment_index::text end
          || ' · ' || v_seg.daily_target::text || ' a day'
          || case when v_seg.rest_weekday = 7 then ' · Sunday off' else '' end;
      end if;
    end if;
  end if;

  v_week := (v_today - (extract(isodow from v_today)::integer - 1))::date;
  v_month := date_trunc('month', v_today)::date;

  -- The next milestone not reached yet, and whether any was reached before it.
  select jsonb_build_object('current', v_lifetime, 'target', m.milestone, 'earnedAny', v_earned <> '{}'::jsonb)
    into v_next
  from (values (1000), (10000), (100000)) m(milestone)
  where not (v_earned ? m.milestone::text) and v_lifetime < m.milestone
  order by m.milestone
  limit 1;

  -- Monday to Sunday of this week: reps, the goal that day (days to come included) and how the day looks.
  select jsonb_agg(jsonb_build_object(
           'date', d.day,
           'reps', d.reps,
           'target', d.target,
           'isToday', d.day = v_today,
           'state', case
             when d.target = 0 then 'rest'
             when d.target > 0 and d.reps >= d.target and d.day <= v_today then 'done'
             when d.day = v_today and d.reps > 0 then 'partial'
             else 'empty'
           end
         ) order by d.day)
    into v_strip
  from (
    select (v_week + g)::date as day,
           coalesce((v_all->>(v_week + g)::text)::integer, 0) as reps,
           (select t.target_reps from private.goal_on((v_week + g)::date) t) as target
    from generate_series(0, 6) g
  ) d;

  -- The next day this week or next that has a goal to hit (rest days skipped), for the reminder text.
  select t.target_reps into v_next_target
  from generate_series(0, 7) g
  cross join lateral private.goal_on((v_today + g)::date) t
  where t.target_reps > 0
  order by g
  limit 1;

  select e.zone into v_newest_zone
  from private.effective_sets(p_pending, p_exclude) e
  order by e.started_at desc, e.client_set_id
  limit 1;

  v_doc := jsonb_build_object(
    'timeZone', v_zone,
    'today', v_today,
    'todayReps', v_today_reps,
    'todaySetCount', v_today_sets,
    'setCount', v_set_count,
    'target', v_target,
    'rest', v_rest,
    'goalMet', v_goal_met,
    'nextTarget', v_next_target,
    'newestSetAway', v_newest_zone is not null and v_newest_zone <> v_zone,
    'usual', v_usual,
    'delta', v_delta,
    'currentStreak', v_current,
    'longestStreak', v_longest,
    'lifetimeReps', v_lifetime,
    'nextMilestone', v_next,
    'badges', jsonb_build_array(
      jsonb_build_object('milestone', 1000, 'earnedOn', v_earned->'1000', 'remaining', case when v_earned ? '1000' then null else 1000 - v_lifetime end),
      jsonb_build_object('milestone', 10000, 'earnedOn', v_earned->'10000', 'remaining', case when v_earned ? '10000' then null else 10000 - v_lifetime end),
      jsonb_build_object('milestone', 100000, 'earnedOn', v_earned->'100000', 'remaining', case when v_earned ? '100000' then null else 100000 - v_lifetime end)
    ),
    'records', jsonb_build_object(
      'bestSet', v_best_set,
      'bestDay', v_best_day,
      'bestWeek', v_best_week,
      'bestMonth', v_best_month
    ),
    'weekStrip', coalesce(v_strip, '[]'::jsonb),
    'recentSets', coalesce((
      select jsonb_agg(jsonb_build_object(
               'clientSetId', r.client_set_id,
               'startedAt', (extract(epoch from r.started_at) * 1000)::bigint,
               'reps', r.counted_reps,
               'isBest', r.client_set_id = v_best_set_id
             ) order by r.started_at desc, r.client_set_id)
      from (
        select e.client_set_id, e.started_at, e.counted_reps
        from private.effective_sets(p_pending, p_exclude) e
        order by e.started_at desc, e.client_set_id
        limit 3
      ) r
    ), '[]'::jsonb),
    'lateSetIds', coalesce((
      select jsonb_agg(e.client_set_id order by e.started_at, e.client_set_id)
      from private.effective_sets(p_pending, p_exclude) e
      where not (e.started_at <= e.received_at + interval '2 minutes'
                 and e.received_at <= e.started_at + make_interval(days => v_backfill))
    ), '[]'::jsonb),
    'setCounts', coalesce((
      select jsonb_object_agg(e.client_set_id, e.counted_reps)
      from private.effective_sets(p_pending, p_exclude) e
      where not e.pending
    ), '{}'::jsonb),
    'program', jsonb_build_object('status', v_status, 'name', v_name, 'detail', v_detail),
    'enrollments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'programId', program_id,
        'customDailyReps', custom_daily_reps,
        'startedOn', started_on,
        'endedOn', ended_on,
        'recordedTimeZone', recorded_time_zone,
        'createdAt', created_at
      ) order by started_on, created_at)
      from public.goal_enrollments where user_id = v_user
    ), '[]'::jsonb)
  );

  if not p_legacy then
    return v_doc;
  end if;

  if v_first_set is null then
    v_points := '[]'::jsonb;
  else
    v_end_week := (greatest(v_today, (select max(local_date::date) from jsonb_object_keys(v_all) as local_date))
      - (extract(isodow from greatest(v_today, (select max(local_date::date) from jsonb_object_keys(v_all) as local_date)))::integer - 1))::date;
    v_cursor := (v_first_set - (extract(isodow from v_first_set)::integer - 1))::date;
    v_points := '[]'::jsonb;
    v_acc := 0;
    while v_cursor <= v_end_week loop
      select coalesce(sum(value::integer), 0) into v_run
      from jsonb_each_text(v_all) as t(key, value)
      where key::date between v_cursor and v_cursor + 6;
      v_acc := v_acc + v_run;
      v_points := v_points || jsonb_build_array(jsonb_build_object('weekStart', v_cursor, 'total', v_acc));
      v_cursor := v_cursor + 7;
    end loop;
  end if;

  return v_doc || jsonb_build_object(
    'charts', jsonb_build_object(
      'day', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'date', d::date,
          'reps', coalesce((v_all->>d::date::text)::integer, 0),
          'target', case when v_goals ? d::date::text then (v_goals->d::date::text->>'target')::integer else null end
        ) order by d), '[]'::jsonb)
        from generate_series((v_today - 13)::timestamp, v_today::timestamp, interval '1 day') d
      ),
      'week', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'start', w::date,
          'reps', coalesce((
            select sum(value::integer) from jsonb_each_text(v_all) as t(key, value)
            where key::date between w::date and w::date + 6
          ), 0)
        ) order by w), '[]'::jsonb)
        from generate_series((v_week - 77)::timestamp, v_week::timestamp, interval '7 days') w
      ),
      'month', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'start', date_trunc('month', m)::date,
          'reps', coalesce((
            select sum(value::integer) from jsonb_each_text(v_all) as t(key, value)
            where key::date >= date_trunc('month', m)::date
              and key::date < (date_trunc('month', m) + interval '1 month')::date
          ), 0)
        ) order by m), '[]'::jsonb)
        from generate_series((v_month - interval '11 months')::timestamp, v_month::timestamp, interval '1 month') m
      ),
      'lifetime', v_points
    ),
    'sets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'clientSetId', e.client_set_id,
        'startedAt', (extract(epoch from e.started_at) * 1000)::bigint,
        'timeZone', (select coalesce(nullif(btrim(s.recorded_time_zone), ''), v_zone) from public.sets s where s.user_id = v_user and s.client_set_id = e.client_set_id),
        'countedReps', e.counted_reps,
        'receivedAt', (extract(epoch from e.received_at) * 1000)::bigint
      ) order by e.started_at, e.client_set_id)
      from private.effective_sets(p_pending, p_exclude) e
    ), '[]'::jsonb)
  );
end $$;

-- The Today / You document. Same shape every call; p_pending is the sets waiting to upload.
create or replace function public.my_progress_v2(p_pending jsonb default '[]'::jsonb)
returns jsonb language sql stable security invoker set search_path = public as $$
  select private.progress_doc(p_pending, null, false)
$$;

-- Builds that shipped before this read my_progress(): the same document plus the old chart and set lists.
create or replace function public.my_progress()
returns jsonb language sql stable security invoker set search_path = public as $$
  select private.progress_doc('[]'::jsonb, null, true)
$$;

-- Which badge a set earns, or null. It compares the numbers with and without that set, and the first
-- rule that fits wins: milestone, longest streak, best set, best day, best week, best month, goal met,
-- set marker. goalMet is also set when the set is what finished today's goal.
create or replace function public.my_set_celebration(p_set_id text, p_pending jsonb default '[]'::jsonb)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_after   jsonb := private.progress_doc(p_pending, null, false);
  v_before  jsonb := private.progress_doc(p_pending, p_set_id, false);
  v_reps    integer;
  v_target  integer;
  v_marker  integer;
  v_newly   boolean;
  v_kind    text;
  v_value   integer;
  v_m       integer;
begin
  select e.counted_reps into v_reps
  from private.effective_sets(p_pending, null) e where e.client_set_id = p_set_id;
  if v_reps is null then return null; end if;

  v_target := (v_after->>'target')::integer;
  v_newly := v_target is not null and v_target > 0
    and (v_before->>'todayReps')::integer < v_target
    and (v_after->>'todayReps')::integer >= v_target;

  if (v_before->>'setCount')::integer = 0 then
    if v_reps <= 0 then return null; end if;
    return case when v_newly then jsonb_build_object('kind', 'first_set', 'goalMet', true)
                else jsonb_build_object('kind', 'first_set') end;
  end if;

  -- The highest milestone this set crossed.
  select max(m) into v_m
  from unnest(array[1000, 10000, 100000]) m
  where (v_before->>'lifetimeReps')::integer < m and (v_after->>'lifetimeReps')::integer >= m;

  if v_m is not null then
    v_kind := 'milestone'; v_value := v_m;
  elsif (v_after->>'longestStreak')::integer > (v_before->>'longestStreak')::integer then
    v_kind := 'longest_streak'; v_value := (v_after->>'longestStreak')::integer;
  elsif v_reps > coalesce((v_before->'records'->'bestSet'->>'reps')::integer, 0) then
    v_kind := 'best_set'; v_value := v_reps;
  elsif coalesce((v_after->'records'->'bestDay'->>'reps')::integer, 0) > coalesce((v_before->'records'->'bestDay'->>'reps')::integer, 0) then
    v_kind := 'best_day'; v_value := (v_after->'records'->'bestDay'->>'reps')::integer;
  elsif coalesce((v_after->'records'->'bestWeek'->>'reps')::integer, 0) > coalesce((v_before->'records'->'bestWeek'->>'reps')::integer, 0) then
    v_kind := 'best_week'; v_value := (v_after->'records'->'bestWeek'->>'reps')::integer;
  elsif coalesce((v_after->'records'->'bestMonth'->>'reps')::integer, 0) > coalesce((v_before->'records'->'bestMonth'->>'reps')::integer, 0) then
    v_kind := 'best_month'; v_value := (v_after->'records'->'bestMonth'->>'reps')::integer;
  elsif v_newly then
    v_kind := 'goal_met'; v_value := v_target;
  else
    select t.set_marker into v_marker from private.goal_on((v_after->>'today')::date) t;
    if v_marker is not null and v_reps >= v_marker then
      v_kind := 'set_marker'; v_value := v_marker;
    end if;
  end if;

  if v_kind is null then return null; end if;
  return jsonb_build_object('kind', v_kind, 'value', v_value)
    || case when v_newly and v_kind <> 'goal_met' then jsonb_build_object('goalMet', true) else '{}'::jsonb end;
end $$;

revoke all on function private.valid_zone(text), private.effective_sets(jsonb, text), private.goal_on(date),
  private.progress_doc(jsonb, text, boolean) from public, anon, authenticated;
grant execute on function private.valid_zone(text), private.effective_sets(jsonb, text), private.goal_on(date),
  private.progress_doc(jsonb, text, boolean) to authenticated;

revoke all on function public.my_progress_v2(jsonb), public.my_set_celebration(text, jsonb) from public, anon, authenticated;
grant execute on function public.my_progress_v2(jsonb), public.my_set_celebration(text, jsonb) to authenticated;
