-- RFC 0002 (phase 1): count reps through a short face-tracking gap, record the face sample
-- rate, and score depth on the face anchor's reachable bottom.
--
-- * reps.depth_inferred: the phone counted the rep through a tracking gap without a tracked
--   sample at the count depth. Older apps never send it, so their reps stay false.
-- * sets.face_sample_hz: face samples per second the phone received while counting.
-- * detector_configs: algorithm version 3 row. Shared anchor bottom 0.178 m (7.0 in), Full 0.90,
--   Good 0.70, count 0.40, top zone 0.25. Sets keep the row they were recorded with, so nothing
--   recorded earlier is re-graded.
-- * rep_metrics: an inferred rep is Good, is not below_count_threshold, and is implausible
--   (inferred_without_gap) unless its stored trace shows untracked points during the rep.
--   Appends depth_inferred.
-- * set_metrics: appends inferred_reps.
-- * submit_set: reads depthInferred per rep and faceSampleHz per set (default false / null).

alter table public.reps add column depth_inferred boolean not null default false;

alter table public.sets add column face_sample_hz real
  check (face_sample_hz between 1 and 120);

insert into public.detector_configs (algorithm_version, floor_distance_m, full_ratio, good_ratio,
    min_count_ratio, top_zone_ratio, min_rep_interval_ms, min_near_duration_ms, smoothing_window,
    proximity_implies_full)
values (3, 0.178, 0.9, 0.7, 0.4, 0.25, 400, 80, 3, true)
on conflict (algorithm_version, floor_distance_m, full_ratio, good_ratio, min_count_ratio,
             top_zone_ratio, min_rep_interval_ms, min_near_duration_ms, smoothing_window,
             proximity_implies_full) do nothing;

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
          calibration_samples, depth_tracking, proximity_available, clock_offset_ms, timer_duration_s,
          recorded_time_zone, end_reason, face_sample_hz)
      values (v_user, p->>'id', v_battle, (p->>'deviceId')::uuid,
          case when p ? 'detectorConfig' then public.ensure_detector_config(p->'detectorConfig') end,
          coalesce((p->>'version')::smallint, 1), p->>'appVersion', p->>'updateId',
          v_start, to_timestamp((p->>'endedAt')::double precision / 1000),
          (p->>'calibratedTopDistance')::real, (p->>'calibrationSamples')::smallint,
          coalesce((p->>'depthTracking')::boolean, true), (p->>'proximityAvailable')::boolean,
          (p->>'clockOffsetMs')::integer,
          (p->>'timerDurationS')::integer,
          nullif(btrim(p->>'timeZone'), ''),
          v_end,
          (p->>'faceSampleHz')::real)
      returning id into v_set;

      insert into public.reps (set_id, rep_index, started_ms, bottom_ms, completed_ms,
          bottom_distance_m, top_distance_m, face_lost_at_bottom, proximity_touched, source, legacy_quality,
          depth_inferred)
      select v_set, r."index",
             round(r."startedAt" - (p->>'startedAt')::double precision)::integer,
             round(r."bottomAt"  - (p->>'startedAt')::double precision)::integer,
             round(r."timestamp" - (p->>'startedAt')::double precision)::integer,
             r."bottomDistance", r."topDistance", coalesce(r."faceLostAtBottom", false),
             r."proximityTouched", coalesce(r.source, 'depth'),
             case when coalesce((p->>'version')::int, 1) < 2 then r.quality end,
             coalesce(r."depthInferred", false)
      from jsonb_to_recordset(coalesce(p->'reps', '[]'::jsonb)) as r(
             "index" smallint, "startedAt" double precision, "bottomAt" double precision,
             "timestamp" double precision, "bottomDistance" real, "topDistance" real,
             "faceLostAtBottom" boolean, "proximityTouched" boolean,
             source public.rep_source, quality public.rep_quality, "depthInferred" boolean);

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

create or replace view public.rep_metrics with (security_invoker = true) as
 WITH base AS (
         SELECT r.set_id,
            r.rep_index,
            r.started_ms,
            r.bottom_ms,
            r.completed_ms,
            r.bottom_distance_m,
            r.top_distance_m,
            r.face_lost_at_bottom,
            r.proximity_touched,
            r.source,
            r.legacy_quality,
            r.depth_inferred,
            s.user_id,
            s.challenge_id AS battle_id,
            s.started_at AS set_started_at,
            s.ended_at AS set_ended_at,
            s.calibrated_top_m,
            c.floor_distance_m,
            c.full_ratio,
            c.good_ratio,
            c.min_count_ratio,
            c.min_rep_interval_ms,
            c.proximity_implies_full,
            public.depth_ratio(s.calibrated_top_m::double precision, r.bottom_distance_m::double precision, c.floor_distance_m::double precision) AS tracked_ratio,
            r.completed_ms - lag(r.completed_ms) OVER (PARTITION BY r.set_id ORDER BY r.rep_index) AS interval_ms
           FROM public.reps r
             JOIN public.sets s ON s.id = r.set_id
             LEFT JOIN public.detector_configs c ON c.id = s.detector_config_id
        ), q AS (
         SELECT b.set_id,
            b.rep_index,
            b.started_ms,
            b.bottom_ms,
            b.completed_ms,
            b.bottom_distance_m,
            b.top_distance_m,
            b.face_lost_at_bottom,
            b.proximity_touched,
            b.source,
            b.legacy_quality,
            b.depth_inferred,
            b.user_id,
            b.battle_id,
            b.set_started_at,
            b.set_ended_at,
            b.calibrated_top_m,
            b.floor_distance_m,
            b.full_ratio,
            b.good_ratio,
            b.min_count_ratio,
            b.min_rep_interval_ms,
            b.proximity_implies_full,
            b.tracked_ratio,
            b.interval_ms,
                CASE
                    WHEN b.proximity_touched AND b.proximity_implies_full THEN GREATEST(COALESCE(b.tracked_ratio, 0::double precision), b.full_ratio::double precision)
                    ELSE b.tracked_ratio
                END AS depth_ratio
           FROM base b
        )
 SELECT set_id,
    rep_index,
    user_id,
    battle_id AS challenge_id,
    started_ms,
    bottom_ms,
    completed_ms,
    set_started_at + make_interval(secs => (completed_ms::numeric / 1000.0)::double precision) AS completed_at,
    depth_ratio,
    round(depth_ratio * 100::double precision)::integer AS depth_pct,
        CASE
            WHEN legacy_quality IS NOT NULL AND depth_ratio IS NULL THEN legacy_quality
            WHEN depth_inferred AND NOT COALESCE(proximity_touched, false) THEN 'good'::public.rep_quality
            WHEN depth_ratio IS NULL THEN
            CASE
                WHEN proximity_touched THEN 'full'::public.rep_quality
                ELSE NULL::public.rep_quality
            END
            WHEN depth_ratio >= full_ratio::double precision THEN 'full'::public.rep_quality
            WHEN depth_ratio >= good_ratio::double precision THEN 'good'::public.rep_quality
            ELSE 'shallow'::public.rep_quality
        END AS quality,
    GREATEST(top_distance_m - bottom_distance_m, 0::real) AS range_of_motion_m,
    bottom_ms - started_ms AS descent_ms,
    completed_ms - bottom_ms AS ascent_ms,
    interval_ms,
    COALESCE(completed_ms - started_ms, interval_ms) AS rep_time_ms,
    face_lost_at_bottom,
    proximity_touched,
        CASE
            WHEN interval_ms IS NOT NULL AND interval_ms < min_rep_interval_ms THEN 'faster_than_detector_allows'::text
            WHEN started_ms IS NOT NULL AND (completed_ms - started_ms) < 300 THEN 'rep_too_short'::text
            WHEN completed_ms::numeric > (EXTRACT(epoch FROM set_ended_at - set_started_at) * 1000::numeric + 1000::numeric) THEN 'after_set_end'::text
            WHEN bottom_distance_m IS NOT NULL AND calibrated_top_m IS NOT NULL AND bottom_distance_m >= calibrated_top_m THEN 'bottom_above_top'::text
            WHEN depth_ratio IS NOT NULL AND NOT COALESCE(proximity_touched, false) AND NOT depth_inferred AND depth_ratio < min_count_ratio::double precision THEN 'below_count_threshold'::text
            WHEN depth_inferred AND NOT (EXISTS ( SELECT 1
               FROM public.set_traces t,
                LATERAL UNNEST(t.t_ms, t.distance_m) pt(ms, d)
              WHERE t.set_id = q.set_id AND pt.d IS NULL AND pt.ms >= COALESCE(q.started_ms, 0) AND pt.ms <= q.completed_ms)) THEN 'inferred_without_gap'::text
            WHEN battle_id IS NOT NULL AND bottom_ms IS NOT NULL AND bottom_distance_m IS NOT NULL AND NOT face_lost_at_bottom AND NOT (EXISTS ( SELECT 1
               FROM public.set_traces t,
                LATERAL UNNEST(t.t_ms, t.distance_m) pt(ms, d)
              WHERE t.set_id = q.set_id AND abs(pt.ms - q.bottom_ms) <= GREATEST(300, 2 * t.resolution_ms) AND pt.d <= (q.bottom_distance_m + 0.03::double precision))) THEN 'not_in_trace'::text
            WHEN (EXISTS ( SELECT 1
               FROM public.set_flags f
              WHERE f.set_id = q.set_id AND f.excludes AND (f.rep_index IS NULL OR f.rep_index = q.rep_index))) THEN 'excluded_by_review'::text
            ELSE NULL::text
        END AS implausible_reason,
    depth_inferred
   FROM q;

create or replace view public.set_metrics with (security_invoker = true) as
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
