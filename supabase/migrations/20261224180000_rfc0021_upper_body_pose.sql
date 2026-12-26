-- RFC 0021: count push-ups from upper-body pose. Old Face ID sets keep scoring under
-- algorithm version 4. Version 5 introduced pose counting. Version 6 grades pose reps from
-- the shoulder-to-wrist drop only. submit_set still accepts 1.3.x face payloads.
-- The phone mirrors rep_metrics in src/core/counting.ts; shared fixtures run through both.

alter table public.detector_configs
  add column if not exists min_elbow_flex_deg numeric(5,2),
  add column if not exists head_bob_drop numeric(4,3),
  add column if not exists joint_confidence numeric(4,3);

insert into public.detector_configs (
    algorithm_version, floor_distance_m, full_ratio, good_ratio, min_count_ratio,
    top_zone_ratio, min_rep_interval_ms, smoothing_window,
    min_elbow_flex_deg, head_bob_drop, joint_confidence)
values (5, 0, 0.9, 0.7, 0.4, 0.25, 400, 3, 35, 0.12, 0.3)
on conflict on constraint detector_configs_settings_key do nothing;

insert into public.detector_configs (
    algorithm_version, floor_distance_m, full_ratio, good_ratio, min_count_ratio,
    top_zone_ratio, min_rep_interval_ms, smoothing_window,
    min_elbow_flex_deg, head_bob_drop, joint_confidence)
values (6, 0, 0.45, 0.30, 0.22, 0.12, 400, 3, null, null, 0.3)
on conflict on constraint detector_configs_settings_key do nothing;

-- Match published rows, including the pose fields on versions 5 and 6. Older apps omit those
-- fields, and their published rows store null there.
create or replace function public.ensure_detector_config(c jsonb)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  if (select auth.uid()) is null
     and coalesce(
           nullif(current_setting('request.jwt.claim.role', true), ''),
           case
             when nullif(current_setting('request.jwt.claims', true), '') is null then null
             else current_setting('request.jwt.claims', true)::jsonb ->> 'role'
           end,
           ''
         ) is distinct from 'service_role'
  then
    raise exception 'not signed in';
  end if;

  select id into v_id
    from public.detector_configs
   where algorithm_version = (c->>'algorithmVersion')::smallint
     and floor_distance_m = (c->>'floorDistance')::numeric
     and full_ratio = (c->>'fullRatio')::numeric
     and good_ratio = (c->>'goodRatio')::numeric
     and min_count_ratio = (c->>'minCountRatio')::numeric
     and top_zone_ratio = (c->>'topZoneRatio')::numeric
     and min_rep_interval_ms = (c->>'minRepIntervalMs')::integer
     and smoothing_window = (c->>'smoothingWindow')::smallint
     and min_elbow_flex_deg is not distinct from (c->>'minElbowFlexDeg')::numeric
     and head_bob_drop is not distinct from (c->>'headBobDrop')::numeric
     and joint_confidence is not distinct from (c->>'jointConfidence')::numeric;

  if v_id is null then
    raise exception 'unknown detector config';
  end if;
  return v_id;
end
$$;

alter table public.sets
  add column if not exists tracker text not null default 'face_distance',
  add column if not exists calibrated_top_span real,
  add column if not exists calibrated_elbow_angle real,
  add column if not exists pose_sample_hz real;

alter table public.sets drop constraint if exists sets_tracker_check;
alter table public.sets add constraint sets_tracker_check
  check (tracker in ('face_distance', 'upper_body_pose'));
alter table public.sets drop constraint if exists sets_calibrated_top_span_check;
alter table public.sets add constraint sets_calibrated_top_span_check
  check (calibrated_top_span is null or calibrated_top_span between 0.05 and 0.95);
alter table public.sets drop constraint if exists sets_pose_sample_hz_check;
alter table public.sets add constraint sets_pose_sample_hz_check
  check (pose_sample_hz is null or pose_sample_hz between 1 and 120);

alter table public.reps
  add column if not exists bottom_depth_ratio real,
  add column if not exists min_elbow_angle real,
  add column if not exists head_bob boolean not null default false,
  add column if not exists pose_lost_at_bottom boolean not null default false;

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
  v_ver    integer := coalesce((p->'detectorConfig'->>'algorithmVersion')::int, 0);
  v_tracker text := case
                      when p->>'tracker' = 'upper_body_pose' or v_ver >= 5 then 'upper_body_pose'
                      else 'face_distance'
                    end;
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
          recorded_time_zone, end_reason, face_sample_hz, tracker, calibrated_top_span,
          calibrated_elbow_angle, pose_sample_hz)
      values (v_user, p->>'id', v_battle, (p->>'deviceId')::uuid,
          case when p ? 'detectorConfig' then public.ensure_detector_config(p->'detectorConfig') end,
          coalesce((p->>'version')::smallint, 1), p->>'appVersion', p->>'updateId',
          v_start, to_timestamp((p->>'endedAt')::double precision / 1000),
          case when v_tracker = 'upper_body_pose' then null else (p->>'calibratedTopDistance')::real end,
          (p->>'calibrationSamples')::smallint,
          coalesce((p->>'depthTracking')::boolean, true),
          (p->>'clockOffsetMs')::integer,
          (p->>'timerDurationS')::integer,
          nullif(btrim(p->>'timeZone'), ''),
          v_end,
          (p->>'faceSampleHz')::real,
          v_tracker,
          case when v_tracker = 'upper_body_pose' then (p->>'calibratedTopSpan')::real end,
          case when v_tracker = 'upper_body_pose' then (p->>'calibratedElbowAngle')::real end,
          (p->>'poseSampleHz')::real)
      returning id into v_set;

      insert into public.reps (set_id, rep_index, started_ms, bottom_ms, completed_ms,
          bottom_distance_m, top_distance_m, face_lost_at_bottom, legacy_quality,
          depth_inferred, bottom_depth_ratio, min_elbow_angle, head_bob, pose_lost_at_bottom)
      select v_set, r."index",
             round(r."startedAt" - (p->>'startedAt')::double precision)::integer,
             round(r."bottomAt"  - (p->>'startedAt')::double precision)::integer,
             round(r."timestamp" - (p->>'startedAt')::double precision)::integer,
             case when v_tracker = 'upper_body_pose' then null else r."bottomDistance" end,
             case when v_tracker = 'upper_body_pose' then null else r."topDistance" end,
             coalesce(r."faceLostAtBottom", false),
             case when coalesce((p->>'version')::int, 1) < 2 then r.quality end,
             coalesce(r."depthInferred", false),
             case when v_tracker = 'upper_body_pose' then r."bottomDepthRatio" end,
             case when v_tracker = 'upper_body_pose' then r."minElbowAngle" end,
             coalesce(r."headBob", false),
             coalesce(r."poseLostAtBottom", false)
      from jsonb_to_recordset(coalesce(p->'reps', '[]'::jsonb)) as r(
             "index" smallint, "startedAt" double precision, "bottomAt" double precision,
             "timestamp" double precision, "bottomDistance" real, "topDistance" real,
             "faceLostAtBottom" boolean, quality public.rep_quality, "depthInferred" boolean,
             "bottomDepthRatio" real, "minElbowAngle" real, "headBob" boolean, "poseLostAtBottom" boolean);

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

-- Same output columns as before, so dependent views stay in place. Pose sets grade from
-- bottom_depth_ratio; face sets keep the version-4 distance rule.
create or replace view public.rep_metrics with (security_invoker = true) as
with base as (
  select r.set_id, r.rep_index, r.started_ms, r.bottom_ms, r.completed_ms,
         r.bottom_distance_m, r.top_distance_m, r.face_lost_at_bottom, r.legacy_quality, r.depth_inferred,
         r.bottom_depth_ratio, r.min_elbow_angle, r.head_bob, r.pose_lost_at_bottom,
         s.user_id, s.challenge_id, s.started_at as set_started_at, s.ended_at as set_ended_at,
         s.calibrated_top_m, s.calibrated_elbow_angle, s.tracker,
         c.full_ratio, c.good_ratio, c.min_count_ratio, c.min_rep_interval_ms,
         c.min_elbow_flex_deg,
         case
           when s.tracker = 'upper_body_pose' then
             case when r.bottom_depth_ratio is null then null
                  else greatest(0::double precision, least(1::double precision, r.bottom_depth_ratio::double precision))
             end
           else public.depth_ratio(s.calibrated_top_m::double precision, r.bottom_distance_m::double precision,
                                   c.floor_distance_m::double precision)
         end as depth_ratio,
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
       case
         when q.tracker = 'upper_body_pose' then q.bottom_depth_ratio
         else greatest(q.top_distance_m - q.bottom_distance_m, 0::real)
       end as range_of_motion_m,
       q.bottom_ms - q.started_ms as descent_ms,
       q.completed_ms - q.bottom_ms as ascent_ms,
       q.interval_ms,
       coalesce(q.completed_ms - q.started_ms, q.interval_ms) as rep_time_ms,
       case when q.tracker = 'upper_body_pose' then q.pose_lost_at_bottom else q.face_lost_at_bottom end as face_lost_at_bottom,
       case
         when q.interval_ms is not null and q.interval_ms < q.min_rep_interval_ms then 'faster_than_detector_allows'
         when q.started_ms is not null and (q.completed_ms - q.started_ms) < 300 then 'rep_too_short'
         when q.completed_ms::numeric > extract(epoch from q.set_ended_at - q.set_started_at) * 1000 + 1000 then 'after_set_end'
         when q.tracker <> 'upper_body_pose' and q.bottom_distance_m is not null and q.calibrated_top_m is not null
              and q.bottom_distance_m >= q.calibrated_top_m then 'bottom_above_top'
         when q.depth_ratio is not null and not q.depth_inferred
              and q.depth_ratio < q.min_count_ratio::double precision then 'below_count_threshold'
         when q.depth_inferred and not exists (
                select 1 from public.set_traces t, lateral unnest(t.t_ms, t.distance_m) pt(ms, d)
                 where t.set_id = q.set_id and pt.d is null
                   and pt.ms >= coalesce(q.started_ms, 0) and pt.ms <= q.completed_ms) then 'inferred_without_gap'
         when q.tracker = 'upper_body_pose' and q.pose_lost_at_bottom and not q.depth_inferred
              and (q.depth_ratio is null or q.depth_ratio < q.min_count_ratio::double precision)
              then 'missing_pose_at_bottom'
         when q.tracker <> 'upper_body_pose' and q.challenge_id is not null and q.bottom_ms is not null
              and q.bottom_distance_m is not null
              and not q.face_lost_at_bottom and not exists (
                select 1 from public.set_traces t, lateral unnest(t.t_ms, t.distance_m) pt(ms, d)
                 where t.set_id = q.set_id and abs(pt.ms - q.bottom_ms) <= greatest(300, 2 * t.resolution_ms)
                   and pt.d <= q.bottom_distance_m + 0.03::double precision) then 'not_in_trace'
         when q.tracker = 'upper_body_pose' and q.challenge_id is not null and q.bottom_ms is not null
              and q.bottom_depth_ratio is not null
              and not q.pose_lost_at_bottom and not exists (
                select 1 from public.set_traces t, lateral unnest(t.t_ms, t.distance_m) pt(ms, d)
                 where t.set_id = q.set_id and abs(pt.ms - q.bottom_ms) <= greatest(300, 2 * t.resolution_ms)
                   and pt.d + 0.03::double precision >= q.bottom_depth_ratio) then 'not_in_trace'
         when exists (
                select 1 from public.set_flags f
                 where f.set_id = q.set_id and f.excludes
                   and (f.rep_index is null or f.rep_index = q.rep_index)) then 'excluded_by_review'
       end as implausible_reason,
       q.depth_inferred
from base q;
