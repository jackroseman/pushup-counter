-- RFC 0013: reliable set sync (#171). The phone keeps every finished set in an outbox until the
-- server answers. This migration adds the server side:
--   submit_sets(p)            one answer per set: accepted, duplicate, deleted or rejected (with a reason).
--                             It never raises for a bad set, so one bad set cannot undo the others.
--   set_rejections            every refusal with its reason, shown to the person in Settings.
--   my_set_rejections()       the signed-in person's undismissed refusals.
--   dismiss_set_rejection(id) hides one; the row is purged 90 days later.
--   sets.queued_at / upload_attempts   how long a set waited on the phone and how many tries it took.
--   sync_health_daily         per day and app version: accepted sets, wait time, refusals by reason.
-- Everything is additive. submit_set, submit-set and the tombstones are unchanged, so installed
-- builds keep working.

alter table public.sets
  add column queued_at timestamptz,
  add column upload_attempts smallint check (upload_attempts is null or upload_attempts >= 0);

create table public.set_rejections (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  client_set_id text not null,
  reason_code   text not null check (reason_code in (
                  'no_reps', 'bad_times', 'too_long', 'bad_value', 'challenge_closed',
                  'not_in_challenge', 'no_attempts_left', 'not_recent_enough',
                  'already_in_challenge', 'other')),
  message       text not null,
  started_at    timestamptz,
  ended_at      timestamptz,
  rep_count     integer,
  challenge_id  uuid,
  device_id     uuid,
  app_version   text,
  update_id     text,
  created_at    timestamptz not null default now(),
  dismissed_at  timestamptz,
  primary key (user_id, client_set_id)
);

alter table public.set_rejections enable row level security;

create policy set_rejections_select on public.set_rejections
  for select to authenticated using (user_id = (select auth.uid()));

-- A person can only hide their own rejection. The column grant below limits the update to that column.
create policy set_rejections_dismiss on public.set_rejections
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.set_rejections from public, anon, authenticated;
grant select on public.set_rejections to authenticated;
grant update (dismissed_at) on public.set_rejections to authenticated;

-- The plain words for each reason. Wording changes here, with no app update.
create or replace function private.set_rejection_message(p_code text)
returns text language sql immutable set search_path = '' as $$
  select case p_code
    when 'no_reps' then 'This set has no push-ups.'
    when 'bad_times' then 'This set ends before it starts.'
    when 'too_long' then 'This set is longer than 2 hours, so it can''t be counted.'
    when 'bad_value' then 'Some of this set''s data is out of range.'
    when 'challenge_closed' then 'The challenge had already closed when this set was saved.'
    when 'not_in_challenge' then 'You weren''t in this challenge.'
    when 'no_attempts_left' then 'You had no attempts left in this challenge.'
    when 'not_recent_enough' then 'This set was too old to use in a challenge.'
    when 'already_in_challenge' then 'This set was already used in a challenge.'
    else 'The server couldn''t accept this set.'
  end $$;

-- Maps the exception submit_set raised to a reason code. Anything unknown is 'other'.
create or replace function private.set_rejection_reason(p_message text, p_state text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_message ~* 'not an accepted participant' then 'not_in_challenge'
    when p_message ~* 'battle not open|battle deadline passed|live battle window closed|battle results are locked' then 'challenge_closed'
    when p_message ~* 'no attempts left' then 'no_attempts_left'
    when p_message ~* 'not recent enough' then 'not_recent_enough'
    when p_message ~* 'already in a battle|was not linked' then 'already_in_challenge'
    when p_state ~ '^(22|23)' then 'bad_value'
    else 'other'
  end $$;

create or replace function private.record_set_rejection(
  p_user uuid, p_client_set_id text, p_code text, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_start double precision;
  v_end   double precision;
  v_dev   uuid;
  v_chal  uuid;
begin
  begin v_start := (p->>'startedAt')::double precision; exception when others then v_start := null; end;
  begin v_end := (p->>'endedAt')::double precision; exception when others then v_end := null; end;
  begin v_dev := (p->>'deviceId')::uuid; exception when others then v_dev := null; end;
  begin v_chal := (p->>'challengeId')::uuid; exception when others then v_chal := null; end;
  insert into public.set_rejections as r (user_id, client_set_id, reason_code, message, started_at, ended_at,
      rep_count, challenge_id, device_id, app_version, update_id)
  values (p_user, p_client_set_id, p_code, private.set_rejection_message(p_code),
      case when v_start between 0 and 4102444800000 then to_timestamp(v_start / 1000) end,
      case when v_end between 0 and 4102444800000 then to_timestamp(v_end / 1000) end,
      case when jsonb_typeof(p->'reps') = 'array' then jsonb_array_length(p->'reps') end,
      v_chal, v_dev, left(p->>'appVersion', 40), left(p->>'updateId', 80))
  on conflict (user_id, client_set_id) do update
    set reason_code = excluded.reason_code, message = excluded.message,
        started_at = excluded.started_at, ended_at = excluded.ended_at, rep_count = excluded.rep_count,
        challenge_id = excluded.challenge_id, device_id = excluded.device_id,
        app_version = excluded.app_version, update_id = excluded.update_id,
        created_at = now(), dismissed_at = null;
end $$;

create or replace function private.clear_set_rejection(p_user uuid, p_client_set_id text)
returns void language sql security definer set search_path = '' as $$
  delete from public.set_rejections where user_id = p_user and client_set_id = p_client_set_id;
$$;

-- How long the set waited on the phone, for sync_health_daily. Only touches a set the caller just saved.
create or replace function private.stamp_set_upload(p_set uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_queued double precision;
  v_tries  double precision;
begin
  begin v_queued := (p->>'queuedAt')::double precision; exception when others then v_queued := null; end;
  begin v_tries := (p->>'attempts')::double precision; exception when others then v_tries := null; end;
  update public.sets
     set queued_at = case when v_queued between 0 and 4102444800000 then to_timestamp(v_queued / 1000) end,
         upload_attempts = case when v_tries between 0 and 32000 then v_tries::smallint end
   where id = p_set and queued_at is null and upload_attempts is null;
end $$;

-- The Data API needs EXECUTE on these because submit_sets is SECURITY INVOKER and calls them.
revoke all on function private.set_rejection_message(text) from public, anon;
revoke all on function private.set_rejection_reason(text, text) from public, anon;
revoke all on function private.record_set_rejection(uuid, text, text, jsonb) from public, anon;
revoke all on function private.stamp_set_upload(uuid, jsonb) from public, anon;
revoke all on function private.clear_set_rejection(uuid, text) from public, anon;
grant execute on function private.set_rejection_message(text) to authenticated, service_role;
grant execute on function private.set_rejection_reason(text, text) to authenticated, service_role;
grant execute on function private.record_set_rejection(uuid, text, text, jsonb) to authenticated, service_role;
grant execute on function private.stamp_set_upload(uuid, jsonb) to authenticated, service_role;
grant execute on function private.clear_set_rejection(uuid, text) to authenticated, service_role;

-- p is a JSON array of set payloads (the same shape submit_set takes, plus queuedAt and attempts), at
-- most 20. The result has one object per entry, in order:
--   { id, status: accepted | duplicate | deleted | rejected, reasonCode?, message? }
-- A set the server cannot accept is answered, never raised, and the answer is stored in set_rejections.
-- Only trouble with the call itself (not signed in, a lock or connection failure) raises, and the phone
-- keeps every entry and tries again.
create or replace function public.submit_sets(p jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v_user   uuid := case when current_user = 'service_role' then (p->0->>'userId')::uuid
                        else (select auth.uid()) end;
  e        jsonb;
  v_id     text;
  v_battle uuid;
  v_start  double precision;
  v_end    double precision;
  v_code   text;
  v_set    uuid;
  v_found  public.sets;
  v_state  text;
  v_msg    text;
  v_out    jsonb := '[]'::jsonb;
  v_res    jsonb;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(p) is distinct from 'array' then
    raise exception 'p must be an array of sets' using errcode = '22023';
  end if;
  if jsonb_array_length(p) > 20 then
    raise exception 'at most 20 sets per call' using errcode = '22023';
  end if;

  for e in select value from jsonb_array_elements(p) loop
    v_id := e->>'id';
    v_res := null;
    v_code := null;

    if jsonb_typeof(e) is distinct from 'object' or v_id is null or btrim(v_id) = '' or length(v_id) > 100 then
      v_out := v_out || jsonb_build_object('id', coalesce(left(v_id, 100), ''), 'status', 'rejected',
        'reasonCode', 'bad_value', 'message', private.set_rejection_message('bad_value'));
      continue;
    end if;

    begin
      v_battle := (e->>'challengeId')::uuid;
      v_start := (e->>'startedAt')::double precision;
      v_end := (e->>'endedAt')::double precision;
    exception when others then
      v_code := 'bad_value';
    end;

    if v_code is null then
      if exists (select 1 from public.deleted_sets d where d.user_id = v_user and d.client_set_id = v_id) then
        delete from public.sets where user_id = v_user and client_set_id = v_id and challenge_id is null;
        perform private.clear_set_rejection(v_user, v_id);
        v_out := v_out || jsonb_build_object('id', v_id, 'status', 'deleted');
        continue;
      end if;
      select * into v_found from public.sets where user_id = v_user and client_set_id = v_id;
      if found and v_found.challenge_id is not distinct from v_battle then
        perform private.clear_set_rejection(v_user, v_id);
        v_out := v_out || jsonb_build_object('id', v_id, 'status', 'duplicate');
        continue;
      end if;
      -- The rules the phone used to apply before sending. A challenge attempt may have no reps (it uses the attempt).
      if v_start is null or v_end is null or v_end < v_start then v_code := 'bad_times';
      elsif v_end - v_start > 7200000 then v_code := 'too_long';
      elsif v_battle is null and (jsonb_typeof(e->'reps') is distinct from 'array' or jsonb_array_length(e->'reps') = 0) then
        v_code := 'no_reps';
      end if;
    end if;

    if v_code is null then
      begin
        v_set := public.submit_set(e);
        perform private.stamp_set_upload(v_set, e);
        perform private.clear_set_rejection(v_user, v_id);
        v_res := jsonb_build_object('id', v_id, 'status', 'accepted');
      exception when others then
        get stacked diagnostics v_msg = message_text;
        v_state := sqlstate;
        if v_msg = 'set was deleted' then
          delete from public.sets where user_id = v_user and client_set_id = v_id and challenge_id is null;
          v_res := jsonb_build_object('id', v_id, 'status', 'deleted');
        elsif v_state ~ '^(22|23|42501|P0001)' and v_msg <> 'not signed in' then
          v_code := private.set_rejection_reason(v_msg, v_state);
        else
          raise;
        end if;
      end;
    end if;

    if v_res is null then
      perform private.record_set_rejection(v_user, v_id, v_code, e);
      v_res := jsonb_build_object('id', v_id, 'status', 'rejected', 'reasonCode', v_code,
                                  'message', private.set_rejection_message(v_code));
    end if;
    v_out := v_out || v_res;
  end loop;
  return v_out;
end $$;

revoke execute on function public.submit_sets(jsonb) from public, anon;
grant execute on function public.submit_sets(jsonb) to authenticated, service_role;

create or replace function public.my_set_rejections()
returns table (client_set_id text, reason_code text, message text, started_at timestamptz,
               ended_at timestamptz, rep_count integer, challenge_id uuid, created_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select r.client_set_id, r.reason_code, r.message, r.started_at, r.ended_at, r.rep_count,
         r.challenge_id, r.created_at
    from public.set_rejections r
   where r.user_id = (select auth.uid()) and r.dismissed_at is null
   order by r.created_at desc, r.client_set_id
$$;

create or replace function public.dismiss_set_rejection(p_client_set_id text)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  update public.set_rejections
     set dismissed_at = now()
   where user_id = (select auth.uid()) and client_set_id = p_client_set_id and dismissed_at is null;
end $$;

revoke execute on function public.my_set_rejections() from public, anon;
revoke execute on function public.dismiss_set_rejection(text) from public, anon;
grant execute on function public.my_set_rejections() to authenticated;
grant execute on function public.dismiss_set_rejection(text) to authenticated;

-- Rejections stay 90 days after the person dismisses them, then go. A daily cron calls this.
create or replace function private.purge_dismissed_set_rejections()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.set_rejections where dismissed_at < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.purge_dismissed_set_rejections() from public, anon, authenticated;

-- Upload health, one row per day, app version and outcome. For the owner (service role) only.
-- Wait time is received_at minus when the phone queued the set; older builds sent no queue time, so
-- their sets fall back to the end of the set.
create view public.sync_health_daily with (security_invoker = true) as
select (s.received_at at time zone 'UTC')::date as day,
       coalesce(s.app_version, 'unknown') as app_version,
       'accepted'::text as outcome,
       null::text as reason_code,
       count(*)::integer as sets,
       count(*) filter (where s.received_at - coalesce(s.queued_at, s.ended_at) < interval '1 minute')::integer as waited_under_1m,
       count(*) filter (where s.received_at - coalesce(s.queued_at, s.ended_at) >= interval '1 minute'
                          and s.received_at - coalesce(s.queued_at, s.ended_at) < interval '1 hour')::integer as waited_under_1h,
       count(*) filter (where s.received_at - coalesce(s.queued_at, s.ended_at) >= interval '1 hour'
                          and s.received_at - coalesce(s.queued_at, s.ended_at) < interval '1 day')::integer as waited_under_1d,
       count(*) filter (where s.received_at - coalesce(s.queued_at, s.ended_at) >= interval '1 day')::integer as waited_longer,
       coalesce(max(s.upload_attempts), 0)::integer as most_attempts
  from public.sets s
 group by 1, 2
union all
select (r.created_at at time zone 'UTC')::date, coalesce(r.app_version, 'unknown'), 'rejected', r.reason_code,
       count(*)::integer, 0, 0, 0, 0, 0
  from public.set_rejections r
 group by 1, 2, 4;

revoke all on public.sync_health_daily from public, anon, authenticated;
grant select on public.sync_health_daily to service_role;
