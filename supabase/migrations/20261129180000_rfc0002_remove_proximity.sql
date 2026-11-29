-- RFC 0002 phase 2 (#99): remove the proximity sensor from counting, and keep one counted-rep
-- rule. The phone mirrors rep_metrics in src/core/counting.ts; supabase/tests/fixtures/counting.json
-- runs the same cases through both, and CI checks the app's bundled config against the newest
-- detector_configs row (this file's version 4 row).
--
-- * rep_metrics: no proximity rules. Quality comes from tracked depth, is Good for a rep counted
--   through a gap (depth_inferred), or is legacy_quality on pre-depth imports. A touched rep is no
--   longer Full or exempt from below_count_threshold. Past reps are re-scored (decided, Q5): the
--   view is computed when read, so this applies to every stored set. Drops proximity_touched.
-- * reps.proximity_touched, reps.source and the rep_source type are dropped (no rep was ever
--   'proximity'). sets.proximity_available is dropped (never written).
-- * detector_configs: proximity_implies_full and min_near_duration_ms are dropped and the unique
--   key is rebuilt without them. Version 4 row: the version 3 numbers.
-- * ensure_detector_config and submit_set ignore proximityTouched, proximityAvailable, source,
--   minNearDurationMs and proximityImpliesFull, so installed 1.3.x apps keep uploading.
-- * set_metrics, challenge_entries and daily / weekly / monthly_totals are recreated unchanged
--   (they depend on rep_metrics), with their grants.

drop view public.monthly_totals;
drop view public.weekly_totals;
drop view public.daily_totals;
drop view public.challenge_entries;
drop view public.set_metrics;
drop view public.rep_metrics;

alter table public.reps drop column proximity_touched, drop column source;
drop type public.rep_source;
alter table public.sets drop column proximity_available;

-- Dropping the columns drops the old unique key with them.
alter table public.detector_configs drop column proximity_implies_full, drop column min_near_duration_ms;
alter table public.detector_configs add constraint detector_configs_settings_key
  unique (algorithm_version, floor_distance_m, full_ratio, good_ratio, min_count_ratio,
          top_zone_ratio, min_rep_interval_ms, smoothing_window);

insert into public.detector_configs (algorithm_version, floor_distance_m, full_ratio, good_ratio,
    min_count_ratio, top_zone_ratio, min_rep_interval_ms, smoothing_window)
values (4, 0.178, 0.9, 0.7, 0.4, 0.25, 400, 3)
on conflict on constraint detector_configs_settings_key do nothing;

create or replace function public.ensure_detector_config(c jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  insert into public.detector_configs (algorithm_version, floor_distance_m, full_ratio, good_ratio,
      min_count_ratio, top_zone_ratio, min_rep_interval_ms, smoothing_window)
  values ((c->>'algorithmVersion')::smallint, (c->>'floorDistance')::numeric, (c->>'fullRatio')::numeric,
          (c->>'goodRatio')::numeric, (c->>'minCountRatio')::numeric, (c->>'topZoneRatio')::numeric,
          (c->>'minRepIntervalMs')::integer, (c->>'smoothingWindow')::smallint)
  on conflict on constraint detector_configs_settings_key do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.detector_configs
     where algorithm_version = (c->>'algorithmVersion')::smallint
       and floor_distance_m = (c->>'floorDistance')::numeric and full_ratio = (c->>'fullRatio')::numeric
       and good_ratio = (c->>'goodRatio')::numeric and min_count_ratio = (c->>'minCountRatio')::numeric
       and top_zone_ratio = (c->>'topZoneRatio')::numeric
       and min_rep_interval_ms = (c->>'minRepIntervalMs')::integer
       and smoothing_window = (c->>'smoothingWindow')::smallint;
  end if;
  return v_id;
end $$;

create or replace function public.submit_set(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_user   uuid := case when current_user = 'service_role' then (p->>'userId')::uuid
                        else (select auth.uid()) end;
  v_start  timestamptz := to_timestamp((p->>'startedAt')::double precision / 1000);
  v_battle uuid := (p->>'challengeId')::uuid;
  v_link   boolean := coalesce((p->>'linkFinishedSet')::boolean, false);
  v_end    text := coalesce(nullif(btrim(p->>'endReason'), ''), 'user');
  v_set    uuid;
  existing public.sets;
  attempt  integer;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if v_battle is not null and current_user <> 'service_role' then
    raise exception 'battle sets go through submit-set';
  end if;

  if exists (
    select 1 from public.deleted_sets d
    where d.user_id = v_user and d.client_set_id = p->>'id'
  ) then
    delete from public.sets
     where user_id = v_user and client_set_id = p->>'id' and challenge_id is null;
    raise exception 'set was deleted' using errcode = '22023';
  end if;

  for attempt in 1..2 loop
    select * into existing from public.sets where user_id = v_user and client_set_id = p->>'id';
    if found then
      if v_battle is null or existing.challenge_id is not distinct from v_battle then
        return existing.id;
      end if;
      if existing.challenge_id is not null then raise exception 'set already in a battle'; end if;
      if not v_link then raise exception 'set already uploaded and was not linked'; end if;
      update public.sets
         set challenge_id = v_battle
       where id = existing.id and user_id = v_user and challenge_id is null
       returning id into v_set;
      if v_set is null then raise exception 'set already in a battle'; end if;
      return v_set;
    end if;

    if v_battle is not null and v_link then
      perform private.assert_finished_set_claim(
        to_timestamp((p->>'endedAt')::double precision / 1000),
        (p->>'timerDurationS')::integer,
        coalesce((p->>'version')::smallint, 1),
        p ? 'detectorConfig',
        v_battle);
    end if;

    begin
      insert into public.sets (user_id, client_set_id, challenge_id, device_id, detector_config_id,
          data_version, app_version, update_id, started_at, ended_at, calibrated_top_m,
          calibration_samples, depth_tracking, clock_offset_ms, timer_duration_s,
          recorded_time_zone, end_reason, face_sample_hz)
      values (v_user, p->>'id', v_battle, (p->>'deviceId')::uuid,
          case when p ? 'detectorConfig' then public.ensure_detector_config(p->'detectorConfig') end,
          coalesce((p->>'version')::smallint, 1), p->>'appVersion', p->>'updateId',
          v_start, to_timestamp((p->>'endedAt')::double precision / 1000),
          (p->>'calibratedTopDistance')::real, (p->>'calibrationSamples')::smallint,
          coalesce((p->>'depthTracking')::boolean, true),
          (p->>'clockOffsetMs')::integer,
          (p->>'timerDurationS')::integer,
          nullif(btrim(p->>'timeZone'), ''),
          v_end,
          (p->>'faceSampleHz')::real)
      returning id into v_set;

      insert into public.reps (set_id, rep_index, started_ms, bottom_ms, completed_ms,
          bottom_distance_m, top_distance_m, face_lost_at_bottom, legacy_quality,
          depth_inferred)
      select v_set, r."index",
             round(r."startedAt" - (p->>'startedAt')::double precision)::integer,
             round(r."bottomAt"  - (p->>'startedAt')::double precision)::integer,
             round(r."timestamp" - (p->>'startedAt')::double precision)::integer,
             r."bottomDistance", r."topDistance", coalesce(r."faceLostAtBottom", false),
             case when coalesce((p->>'version')::int, 1) < 2 then r.quality end,
             coalesce(r."depthInferred", false)
      from jsonb_to_recordset(coalesce(p->'reps', '[]'::jsonb)) as r(
             "index" smallint, "startedAt" double precision, "bottomAt" double precision,
             "timestamp" double precision, "bottomDistance" real, "topDistance" real,
             "faceLostAtBottom" boolean, quality public.rep_quality, "depthInferred" boolean);

      if jsonb_typeof(p->'trace') = 'array' and jsonb_array_length(p->'trace') > 0 then
        insert into public.set_traces (set_id, resolution_ms, t_ms, distance_m)
        select v_set, coalesce((p->>'traceResolutionMs')::integer, 100),
               array_agg((e->>0)::integer order by o), array_agg((e->>1)::real order by o)
        from jsonb_array_elements(p->'trace') with ordinality as t(e, o);
      end if;
      perform private.queue_set_submitted(v_set);
      return v_set;
    exception when unique_violation then
      if attempt = 2 then raise; end if;
    end;
  end loop;
  raise exception 'could not save set';
end $function$;

-- Per-rep grade and plausibility. src/core/counting.ts (judgeSet) mirrors this rule for rule.
create view public.rep_metrics with (security_invoker = true) as
with base as (
  select r.set_id, r.rep_index, r.started_ms, r.bottom_ms, r.completed_ms,
         r.bottom_distance_m, r.top_distance_m, r.face_lost_at_bottom, r.legacy_quality, r.depth_inferred,
         s.user_id, s.challenge_id, s.started_at as set_started_at, s.ended_at as set_ended_at,
         s.calibrated_top_m,
         c.full_ratio, c.good_ratio, c.min_count_ratio, c.min_rep_interval_ms,
         public.depth_ratio(s.calibrated_top_m::double precision, r.bottom_distance_m::double precision,
                            c.floor_distance_m::double precision) as depth_ratio,
         r.completed_ms - lag(r.completed_ms) over (partition by r.set_id order by r.rep_index) as interval_ms
  from public.reps r
  join public.sets s on s.id = r.set_id
  left join public.detector_configs c on c.id = s.detector_config_id
)
select q.set_id,
       q.rep_index,
       q.user_id,
       q.challenge_id,
       q.started_ms,
       q.bottom_ms,
       q.completed_ms,
       q.set_started_at + make_interval(secs => (q.completed_ms::numeric / 1000.0)::double precision) as completed_at,
       q.depth_ratio,
       round(q.depth_ratio * 100)::integer as depth_pct,
       case
         when q.legacy_quality is not null and q.depth_ratio is null then q.legacy_quality
         when q.depth_inferred then 'good'::public.rep_quality
         when q.depth_ratio is null then null::public.rep_quality
         when q.depth_ratio >= q.full_ratio::double precision then 'full'::public.rep_quality
         when q.depth_ratio >= q.good_ratio::double precision then 'good'::public.rep_quality
         else 'shallow'::public.rep_quality
       end as quality,
       greatest(q.top_distance_m - q.bottom_distance_m, 0::real) as range_of_motion_m,
       q.bottom_ms - q.started_ms as descent_ms,
       q.completed_ms - q.bottom_ms as ascent_ms,
       q.interval_ms,
       coalesce(q.completed_ms - q.started_ms, q.interval_ms) as rep_time_ms,
       q.face_lost_at_bottom,
       case
         when q.interval_ms is not null and q.interval_ms < q.min_rep_interval_ms then 'faster_than_detector_allows'
         when q.started_ms is not null and (q.completed_ms - q.started_ms) < 300 then 'rep_too_short'
         when q.completed_ms::numeric > extract(epoch from q.set_ended_at - q.set_started_at) * 1000 + 1000 then 'after_set_end'
         when q.bottom_distance_m is not null and q.calibrated_top_m is not null
              and q.bottom_distance_m >= q.calibrated_top_m then 'bottom_above_top'
         when q.depth_ratio is not null and not q.depth_inferred
              and q.depth_ratio < q.min_count_ratio::double precision then 'below_count_threshold'
         when q.depth_inferred and not exists (
                select 1 from public.set_traces t, lateral unnest(t.t_ms, t.distance_m) pt(ms, d)
                 where t.set_id = q.set_id and pt.d is null
                   and pt.ms >= coalesce(q.started_ms, 0) and pt.ms <= q.completed_ms) then 'inferred_without_gap'
         when q.challenge_id is not null and q.bottom_ms is not null and q.bottom_distance_m is not null
              and not q.face_lost_at_bottom and not exists (
                select 1 from public.set_traces t, lateral unnest(t.t_ms, t.distance_m) pt(ms, d)
                 where t.set_id = q.set_id and abs(pt.ms - q.bottom_ms) <= greatest(300, 2 * t.resolution_ms)
                   and pt.d <= q.bottom_distance_m + 0.03::double precision) then 'not_in_trace'
         when exists (
                select 1 from public.set_flags f
                 where f.set_id = q.set_id and f.excludes
                   and (f.rep_index is null or f.rep_index = q.rep_index)) then 'excluded_by_review'
       end as implausible_reason,
       q.depth_inferred
from base q;

create view public.set_metrics with (security_invoker = true) as
 WITH agg AS (
         SELECT rep_metrics.set_id,
            count(*) AS total_reps,
            count(*) FILTER (WHERE rep_metrics.quality = 'full'::public.rep_quality) AS full_reps,
            count(*) FILTER (WHERE rep_metrics.quality = 'good'::public.rep_quality) AS good_reps,
            count(*) FILTER (WHERE rep_metrics.quality = 'shallow'::public.rep_quality) AS shallow_reps,
            count(*) FILTER (WHERE rep_metrics.quality >= 'good'::public.rep_quality AND rep_metrics.implausible_reason IS NULL) AS good_or_better_reps,
            count(*) FILTER (WHERE rep_metrics.implausible_reason IS NOT NULL) AS implausible_reps,
            count(*) FILTER (WHERE rep_metrics.depth_inferred) AS inferred_reps,
            avg(rep_metrics.depth_pct) AS avg_depth_pct,
            stddev_pop(rep_metrics.depth_pct) AS depth_std_pct,
            count(rep_metrics.depth_pct) AS depth_samples,
            avg(rep_metrics.interval_ms) FILTER (WHERE rep_metrics.interval_ms > 0) AS avg_interval_ms,
            percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (rep_metrics.interval_ms::double precision)) FILTER (WHERE rep_metrics.interval_ms > 0) AS median_interval_ms,
            avg(rep_metrics.descent_ms) AS avg_descent_ms,
            avg(rep_metrics.ascent_ms) AS avg_ascent_ms,
            min(COALESCE(rep_metrics.started_ms, 0)) FILTER (WHERE rep_metrics.rep_index = 1) AS first_rep_start_ms,
            max(rep_metrics.completed_ms) AS last_rep_ms,
            min(rep_metrics.rep_time_ms) AS fastest_rep_ms,
            max(rep_metrics.rep_time_ms) AS slowest_rep_ms
           FROM public.rep_metrics
          GROUP BY rep_metrics.set_id
        ), iv AS (
         SELECT rep_metrics.set_id,
            rep_metrics.interval_ms,
            row_number() OVER (PARTITION BY rep_metrics.set_id ORDER BY rep_metrics.rep_index) AS k,
            count(*) OVER (PARTITION BY rep_metrics.set_id) AS m
           FROM public.rep_metrics
          WHERE rep_metrics.interval_ms > 0
        ), tempo AS (
         SELECT iv.set_id,
            avg(iv.interval_ms) FILTER (WHERE iv.k <= GREATEST(1::bigint, iv.m / 3)) AS first_third_ms,
            avg(iv.interval_ms) FILTER (WHERE iv.k > (iv.m - GREATEST(1::bigint, iv.m / 3))) AS last_third_ms
           FROM iv
          WHERE iv.m >= 3
          GROUP BY iv.set_id
        ), dp AS (
         SELECT rep_metrics.set_id,
            rep_metrics.depth_pct,
            row_number() OVER (PARTITION BY rep_metrics.set_id ORDER BY rep_metrics.rep_index) AS k,
            count(*) OVER (PARTITION BY rep_metrics.set_id) AS m
           FROM public.rep_metrics
          WHERE rep_metrics.depth_pct IS NOT NULL
        ), depth_thirds AS (
         SELECT dp.set_id,
            avg(dp.depth_pct) FILTER (WHERE dp.k <= GREATEST(1::bigint, dp.m / 3)) AS first_third_pct,
            avg(dp.depth_pct) FILTER (WHERE dp.k > (dp.m - GREATEST(1::bigint, dp.m / 3))) AS last_third_pct
           FROM dp
          WHERE dp.m >= 3
          GROUP BY dp.set_id
        )
 SELECT s.id AS set_id,
    s.user_id,
    s.challenge_id,
    s.started_at,
    s.ended_at,
    round(EXTRACT(epoch FROM s.ended_at - s.started_at))::integer AS duration_s,
    COALESCE(a.total_reps, 0::bigint) AS total_reps,
    COALESCE(a.full_reps, 0::bigint) AS full_reps,
    COALESCE(a.good_reps, 0::bigint) AS good_reps,
    COALESCE(a.shallow_reps, 0::bigint) AS shallow_reps,
    COALESCE(a.implausible_reps, 0::bigint) AS implausible_reps,
        CASE
            WHEN a.total_reps > 0 THEN round(100.0 * a.full_reps::numeric / a.total_reps::numeric)::integer
            ELSE 0
        END AS percent_full,
    round((a.last_rep_ms - a.first_rep_start_ms)::numeric / 1000.0, 1) AS active_duration_s,
        CASE
            WHEN a.total_reps >= 2 AND a.avg_interval_ms > 0::numeric THEN round(60000.0 / a.avg_interval_ms, 1)
            ELSE NULL::numeric
        END AS reps_per_minute,
    round(a.avg_interval_ms / 1000.0, 2) AS avg_interval_s,
    round((a.median_interval_ms / 1000.0::double precision)::numeric, 2) AS median_interval_s,
    round(t.first_third_ms / 1000.0, 2) AS tempo_first_third_s,
    round(t.last_third_ms / 1000.0, 2) AS tempo_last_third_s,
    round(100.0 * (t.last_third_ms - t.first_third_ms) / NULLIF(t.first_third_ms, 0::numeric))::integer AS tempo_change_pct,
        CASE
            WHEN t.first_third_ms IS NULL THEN NULL::text
            WHEN ((t.last_third_ms - t.first_third_ms) / t.first_third_ms) > 0.10 THEN 'slowing'::text
            WHEN ((t.last_third_ms - t.first_third_ms) / t.first_third_ms) < '-0.10'::numeric THEN 'speeding-up'::text
            ELSE 'steady'::text
        END AS tempo_trend,
    round(a.avg_depth_pct)::integer AS avg_depth_pct,
    round(a.depth_std_pct, 1) AS depth_std_pct,
        CASE
            WHEN a.depth_samples < 2 THEN NULL::text
            WHEN a.depth_std_pct < 6::numeric THEN 'very consistent'::text
            WHEN a.depth_std_pct < 12::numeric THEN 'consistent'::text
            ELSE 'variable'::text
        END AS depth_consistency,
    round(d.last_third_pct - d.first_third_pct)::integer AS depth_change_pct,
    round(a.avg_descent_ms / 1000.0, 2) AS avg_descent_s,
    round(a.avg_ascent_ms / 1000.0, 2) AS avg_ascent_s,
    round(a.fastest_rep_ms::numeric / 1000.0, 2) AS fastest_rep_s,
    round(a.slowest_rep_ms::numeric / 1000.0, 2) AS slowest_rep_s,
    COALESCE(a.good_or_better_reps, 0::bigint) AS good_or_better_reps,
    COALESCE(a.inferred_reps, 0::bigint) AS inferred_reps
   FROM public.sets s
     LEFT JOIN agg a ON a.set_id = s.id
     LEFT JOIN tempo t ON t.set_id = s.id
     LEFT JOIN depth_thirds d ON d.set_id = s.id;

create view public.challenge_entries with (security_invoker = true) as
with valid as (
  select rm.set_id, rm.rep_index, rm.depth_pct,
         rm.completed_ms - lag(rm.completed_ms) over (partition by rm.set_id order by rm.rep_index)
           as valid_interval_ms
  from public.rep_metrics rm
  join public.challenges b on b.id = rm.challenge_id
  where b.kind = 'best_set'
    and rm.implausible_reason is null
    and rm.quality >= b.min_quality
    and (b.duration_s is null or rm.completed_ms <= b.duration_s * 1000)
), entry_sets as (
  select s.id, s.user_id, s.challenge_id, s.started_at, s.ended_at, s.id as entry_set_id
  from public.sets s
  join public.challenges b on b.id = s.challenge_id
  where b.kind = 'best_set'
    and (b.mode <> 'live'
         or abs(extract(epoch from s.started_at - b.starts_at) + coalesce(s.clock_offset_ms, 0) / 1000.0) <= 30)
)
select e.challenge_id, e.user_id, e.entry_set_id,
       count(e.id)            as sets,
       min(e.started_at)      as first_started_at,
       max(e.ended_at)        as finished_at,
       count(v.rep_index)     as valid_reps,
       avg(v.depth_pct)       as avg_depth_pct,
       stddev_pop(v.depth_pct) as depth_std_pct,
       count(v.valid_interval_ms)      as interval_count,
       avg(v.valid_interval_ms)        as avg_interval_ms,
       stddev_pop(v.valid_interval_ms) as interval_std_ms
from entry_sets e
left join valid v on v.set_id = e.id
group by e.challenge_id, e.user_id, e.entry_set_id;

create view public.daily_totals with (security_invoker = true) as
select s.user_id,
       (s.started_at at time zone s.recorded_time_zone)::date as local_date,
       sum(m.good_or_better_reps)::integer as counted_reps,
       count(*)::integer as set_count
from public.sets s
join public.set_metrics m on m.set_id = s.id
group by 1, 2;

create view public.weekly_totals with (security_invoker = true) as
select user_id,
       (local_date - (extract(isodow from local_date)::integer - 1))::date as week_start,
       sum(counted_reps)::integer as counted_reps
from public.daily_totals
group by 1, 2;

create view public.monthly_totals with (security_invoker = true) as
select user_id,
       date_trunc('month', local_date)::date as month_start,
       sum(counted_reps)::integer as counted_reps
from public.daily_totals
group by 1, 2;

-- The same grants as before (new views would otherwise get the schema's default privileges).
revoke all on public.rep_metrics, public.set_metrics, public.challenge_entries,
  public.daily_totals, public.weekly_totals, public.monthly_totals from public, anon, authenticated, service_role;
grant all on public.rep_metrics, public.set_metrics to authenticated, service_role;
grant all on public.challenge_entries to anon, authenticated, service_role;
grant select on public.daily_totals, public.weekly_totals, public.monthly_totals to authenticated;
grant all on public.daily_totals, public.weekly_totals, public.monthly_totals to service_role;
