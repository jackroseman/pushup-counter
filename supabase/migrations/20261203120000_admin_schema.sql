-- RFC 0014 (admin dashboard), part 1: the locked-down `admin` schema and who may use it.
--
--   private.admins                    the allowlist. One row per admin. No API role can read it.
--   private.user_is_admin(uuid)       is that user on the list
--   private.is_admin()                is the signed-in caller on the list. The gate every admin function starts with
--   private.custom_access_token_hook  Auth hook: puts role=admin in the token of a user on the list
--   schema admin, role admin          the separate permission tier. Only the admin role can use the schema
--   admin.overview(p_days)            first gated function: headline platform numbers
--
-- The admin role inherits `authenticated`. So a signed-in admin keeps every app permission (tables with
-- row-level security, app RPCs, realtime) when their token says role=admin, and the schema grants flow one
-- way only: `anon` and `authenticated` get nothing in schema admin. Access is still decided by the list, not
-- by the token: every function in schema admin starts with private.is_admin(), so a leftover token of a
-- removed admin is refused on the next call.
--
-- Adds objects only. Nothing existing is replaced or revoked. Schema admin is not reachable over the Data API
-- until it is added to Exposed schemas in the project settings (a one-time dashboard step; it grants nothing).

-- The role. Created once; a re-run leaves it alone.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'admin') then
    create role admin nologin inherit;
  end if;
end
$$;
-- The API's login role switches to `admin` when the token says so, as it does for `authenticated`.
grant admin to authenticator;
-- One-way inheritance: admin gets what a signed-in user gets. Never the reverse.
grant authenticated to admin;

-- The allowlist. Rows are added by hand in the project dashboard.
create table if not exists private.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.admins enable row level security;
revoke all on private.admins from public, anon, authenticated, admin;

-- Is this user on the list. Used by the Auth hook, which has no signed-in caller.
create or replace function private.user_is_admin(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins a where a.user_id = p_user)
$$;

-- Is the signed-in caller on the list. The list is read on every call, so removing a row ends access at once.
create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.user_is_admin((select auth.uid()))
$$;

-- Auth "Custom Access Token" hook. Turned on by hand in the project's Auth settings; until then this does
-- nothing. It runs for every sign-in and token refresh: a user on the list gets role=admin, everyone else
-- keeps the token exactly as it was.
create or replace function private.custom_access_token_hook(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := nullif(event ->> 'user_id', '')::uuid;
begin
  if v_user is not null and private.user_is_admin(v_user) then
    return jsonb_set(event, '{claims,role}', '"admin"'::jsonb);
  end if;
  return event;
end
$$;

revoke all on function private.user_is_admin(uuid), private.is_admin(), private.custom_access_token_hook(jsonb)
  from public, anon, authenticated, admin;
-- Auth runs the hook as supabase_auth_admin. Nobody else needs it.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema private to supabase_auth_admin;
    grant execute on function private.custom_access_token_hook(jsonb) to supabase_auth_admin;
  end if;
end
$$;

-- The schema. Only the admin role may use it. Every function granted here must also begin with the
-- private.is_admin() check (the CI guard in supabase/tests/admin-guard.mjs enforces both).
create schema if not exists admin;
revoke all on schema admin from public, anon, authenticated;
grant usage on schema admin to admin;

-- admin.overview: headline numbers. All days are New York days. A user is "active" on a day when they
-- logged at least one set that day. Reps are the counted reps the app shows (good or better, plausible).
-- Deleted accounts take their sets with them, so they are never counted.
create or replace function admin.overview(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone   constant text := 'America/New_York';
  v_days   integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today  date := (now() at time zone v_zone)::date;
  v_result jsonb;
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  with day_sets as (
    select s.user_id,
           (s.started_at at time zone v_zone)::date as day,
           m.good_or_better_reps as reps
      from public.sets s
      join public.set_metrics m on m.set_id = s.id
  )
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

revoke all on function admin.overview(integer) from public, anon, authenticated;
grant execute on function admin.overview(integer) to admin;
