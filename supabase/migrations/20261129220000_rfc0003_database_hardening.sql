-- RFC 0003: database hardening from Supabase advisor findings (#102).
--
-- * Pin search_path on the five functions that still left it unset.
-- * Index goal_enrollments(program_id).
-- * ensure_detector_config requires a signed-in caller (or service_role) and only
--   returns a published detector_configs row. It no longer inserts a made-up
--   combination. Signed-out local counting is unaffected (this function runs only
--   on a signed-in upload). Historical published rows (v2 for installed 1.3.x,
--   v3 from RFC 0002 phase 1, v4 current) are seeded so old and current apps
--   keep uploading.
-- * Revoke leftover EXECUTE on private functions from public/anon/authenticated,
--   then grant it only where a SECURITY INVOKER public function or view, or an
--   RLS policy, needs the caller to have it. queue_set_submitted stays granted
--   to authenticated because public.submit_set is invoker and calls it. These
--   grants are not Data API routes: the Data API exposes public, not private.

-- -------------------------------------------------------------------------------------
-- Published counting settings. ON CONFLICT keeps ids already on staging/prod.
-- -------------------------------------------------------------------------------------
insert into public.detector_configs (algorithm_version, floor_distance_m, full_ratio, good_ratio,
    min_count_ratio, top_zone_ratio, min_rep_interval_ms, smoothing_window)
values
  (2, 0.08, 0.7, 0.45, 0.3, 0.2, 400, 3),
  (3, 0.178, 0.9, 0.7, 0.4, 0.25, 400, 3),
  (4, 0.178, 0.9, 0.7, 0.4, 0.25, 400, 3)
on conflict on constraint detector_configs_settings_key do nothing;

create or replace function public.ensure_detector_config(c jsonb)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  -- SECURITY DEFINER: current_user is the owner, not the caller. Signed-in uploads
  -- have auth.uid(). The submit-set edge function uses the service_role key;
  -- PostgREST exposes that as request.jwt.claim.role / request.jwt.claims.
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
     and smoothing_window = (c->>'smoothingWindow')::smallint;

  if v_id is null then
    raise exception 'unknown detector config';
  end if;
  return v_id;
end
$$;

-- -------------------------------------------------------------------------------------
-- Pin search_path on the five helpers. Bodies are unchanged.
-- -------------------------------------------------------------------------------------
create or replace function public.tg_sets_fill_time_zone()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  z text;
begin
  if new.recorded_time_zone is null or btrim(new.recorded_time_zone) = '' then
    select time_zone into z from public.profiles where id = new.user_id;
    new.recorded_time_zone := coalesce(nullif(btrim(z), ''), 'UTC');
  else
    new.recorded_time_zone := btrim(new.recorded_time_zone);
  end if;
  begin
    perform now() at time zone new.recorded_time_zone;
  exception when invalid_parameter_value then
    raise exception 'unknown time zone';
  end;
  return new;
end
$$;

create or replace function private.time_in_quiet(p_at time, p_start time, p_end time)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_start = p_end then false
    when p_start < p_end then p_at >= p_start and p_at < p_end
    else p_at >= p_start or p_at < p_end
  end;
$$;

create or replace function private.notification_is_quiet(p_kind text)
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select p_kind in (
    'daily_nudge', 'weekly_recap', 'pass_ping',
    'challenge_reminder', 'challenge_reminder_half'
  );
$fn$;

create or replace function private.standing_score(
  p_kind public.challenge_kind,
  p_metric public.challenge_metric,
  p_valid_reps integer,
  p_metric_value numeric,
  p_days integer
) returns numeric
language sql
immutable
set search_path = ''
as $fn$
  select case
    when p_kind = 'streak' then coalesce(p_days, 0)::numeric
    when p_kind = 'best_set' and p_metric is not null and p_metric is distinct from 'rep_count'
      then coalesce(p_metric_value, 0)
    else coalesce(p_valid_reps, 0)::numeric
  end;
$fn$;

create or replace function private.person_label(p_username text, p_display text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(trim(p_display), ''), case when p_username is not null then p_username end, 'Someone');
$$;

create index if not exists goal_enrollments_program_id_idx
  on public.goal_enrollments (program_id);

-- -------------------------------------------------------------------------------------
-- Private execute grants: drop leftovers, keep only what invoker callers and RLS need.
-- -------------------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private'
       and p.prokind = 'f'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end
$$;

-- Needed by SECURITY INVOKER public RPCs, security_invoker views, or RLS policies.
grant execute on function private.me() to authenticated, service_role;
grant execute on function private.are_friends(uuid, uuid) to authenticated, service_role;
grant execute on function private.is_challenge_member(uuid) to authenticated, service_role;
grant execute on function private.can_join_challenge_channel(text) to authenticated, service_role;
grant execute on function private.challenge_rows(uuid) to authenticated, service_role;
grant execute on function private.challenge_title(uuid) to authenticated, service_role;
grant execute on function private.person_label(text, text) to authenticated, service_role;
grant execute on function private.today_streak_reps(uuid, uuid) to authenticated, service_role;
-- submit_set is SECURITY INVOKER and calls this; it is not a Data API route.
grant execute on function private.queue_set_submitted(uuid) to authenticated, service_role;
grant execute on function private.standings_best_set(uuid) to authenticated, service_role;
grant execute on function private.standings_total(uuid) to authenticated, service_role;
grant execute on function private.standings_streak(uuid) to authenticated, service_role;
grant execute on function private.standings_team(uuid) to authenticated, service_role;
grant execute on function private.standings_one(uuid, public.challenge_kind) to authenticated, service_role;
grant execute on function private.counted_reps(uuid) to authenticated, service_role;
grant execute on function private.upload_grace_s() to authenticated, service_role;

alter default privileges in schema private revoke all on functions from public;
alter default privileges in schema private revoke all on functions from anon;
alter default privileges in schema private revoke all on functions from authenticated;
