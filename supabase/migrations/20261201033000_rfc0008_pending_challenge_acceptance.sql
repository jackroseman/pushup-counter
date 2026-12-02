-- RFC 0008: 3-day invite window, open-list opinions, and accepted-only results.
-- Does not rewrite invite_expires_at on existing challenges.

update public.app_settings
set
  value = jsonb_set(coalesce(value, '{}'::jsonb), '{invite_accept_days}', '3', true),
  description = 'Async battles: deadlines, timed presets, attempts, max-reps cap (max_reps_cap_s), '
    || 'claim_set_max_age_s (how recently a solo set must have ended to be used as the creator''s attempt), '
    || 'multi-day window length in days, and invite_accept_days (1 to 30, default 3).'
where key = 'async_battle_defaults';

-- -------------------------------------------------------------------------------------
-- create_challenge: invite_expires_at is 3 days from now, or ends_at if that is sooner.
-- Existing rows are left unchanged. Invite links use the same expiry.
-- -------------------------------------------------------------------------------------
create or replace function public.create_challenge(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_me       uuid := private.me();
  d          jsonb := coalesce(public.setting('async_battle_defaults'), '{}');
  v_team     jsonb := coalesce(public.setting('team_targets'), '{}'::jsonb);
  v_streak   jsonb := coalesce(public.setting('streak_lengths'), '{}'::jsonb);
  v_kind     public.challenge_kind;
  v_window   public.challenge_window;
  v_metric   public.challenge_metric;
  v_duration integer;
  v_hours    numeric := coalesce((p->>'deadlineHours')::numeric, (d->>'deadline_hours')::numeric, 24);
  v_max_days integer := least(greatest(coalesce((public.setting('challenge_custom_max_days'))::text::integer, 92), 1), 366);
  v_max      integer := coalesce((p->>'maxParticipants')::integer, (public.setting('async_max_participants'))::text::integer, 8);
  v_friends  uuid[] := coalesce((select array_agg(distinct x::uuid) from jsonb_array_elements_text(coalesce(p->'friendIds', '[]')) x), '{}');
  v_link     boolean := coalesce((p->>'inviteLink')::boolean, false);
  v_zone     text;
  v_local    timestamp;
  v_start_local timestamp;
  v_end_local timestamp;
  v_starts   timestamptz;
  v_ends     timestamptz;
  v_id       uuid;
  v_token    text;
  v_score    smallint := coalesce((public.setting('scoring_version'))::text::smallint, 1);
  v_days     integer;
  v_min_days integer;
  v_max_span integer;
  v_target   integer;
  v_min_t    integer;
  v_max_t    integer;
  v_duration_days integer;
  v_invite_days integer;
  v_invite_expires timestamptz;
begin
  if coalesce(p->>'mode', 'async') <> 'async' then
    raise exception 'live battles are not available yet';
  end if;
  if not exists (select 1 from public.profiles where id = v_me) then
    raise exception 'pick a username first';
  end if;
  begin
    v_kind := (p->>'kind')::public.challenge_kind;
  exception when others then
    raise exception 'kind must be best_set, total, streak, or team';
  end;
  if v_kind is null then
    raise exception 'kind must be best_set, total, streak, or team';
  end if;

  select coalesce(time_zone, 'UTC') into v_zone from public.profiles where id = v_me;
  if v_kind = 'best_set' then
    v_metric := coalesce(p->>'metric', 'rep_count')::public.challenge_metric;
    if p ? 'durationS' and nullif(p->>'durationS', '') is not null then
      v_duration := (p->>'durationS')::integer;
      if v_duration is null or not (coalesce(d->'timed_durations_s', '[60,120]') @> to_jsonb(v_duration)) then
        raise exception 'timed battles last % seconds', coalesce(d->'timed_durations_s', '[60,120]');
      end if;
      v_metric := 'rep_count';
    end if;
    if v_hours <= 0 or v_hours > coalesce((d->>'max_deadline_hours')::numeric, 168) then
      raise exception 'deadline must be within % hours', coalesce((d->>'max_deadline_hours')::numeric, 168);
    end if;
    v_ends := now() + make_interval(secs => v_hours * 3600);
  elsif v_kind = 'streak' then
    v_metric := null;
    v_min_days := coalesce((v_streak->>'min_days')::integer, 3);
    v_max_span := coalesce((v_streak->>'max_days')::integer, 92);
    v_days := coalesce((p->>'streakDays')::integer, 7);
    if v_days < v_min_days or v_days > v_max_span then
      raise exception 'a streak face-off is % to % days', v_min_days, v_max_span;
    end if;
    v_local := now() at time zone v_zone;
    v_start_local := date_trunc('day', v_local);
    v_end_local := v_start_local + make_interval(days => v_days);
    v_starts := v_start_local at time zone v_zone;
    v_ends := v_end_local at time zone v_zone;
  else
    v_metric := null;
    if nullif(p->>'window', '') = 'custom' then
      v_window := 'custom';
      v_starts := (p->>'customStartsAt')::timestamptz;
      v_ends := (p->>'customEndsAt')::timestamptz;
      if v_starts is null or v_ends is null or v_ends <= v_starts then
        raise exception 'custom window needs a start and a later end';
      end if;
      if v_ends - v_starts < interval '1 hour' then
        raise exception 'custom window must be at least 1 hour';
      end if;
      if v_ends - v_starts > make_interval(days => v_max_days) then
        raise exception 'custom window must be within % days', v_max_days;
      end if;
    else
      v_duration_days := coalesce(
        (p->>'durationDays')::integer,
        case p->>'window'
          when 'day' then 1
          when 'week' then 7
          when 'month' then 30
          else null
        end,
        case when v_kind = 'team' then 7 else null end
      );
      if v_duration_days is null or v_duration_days not in (1, 7, 14, 30) then
        raise exception 'length must be 1, 7, 14, or 30 days';
      end if;
      v_local := now() at time zone v_zone;
      v_start_local := date_trunc('day', v_local);
      v_end_local := v_start_local + make_interval(days => v_duration_days);
      v_starts := v_start_local at time zone v_zone;
      v_ends := v_end_local at time zone v_zone;
    end if;
    if v_kind = 'team' then
      v_min_t := coalesce((v_team->>'min')::integer, 10);
      v_max_t := coalesce((v_team->>'max')::integer, 100000);
      v_target := coalesce((p->>'targetReps')::integer, (v_team->>'default')::integer, 500);
      if v_target < v_min_t or v_target > v_max_t then
        raise exception 'team goal must be from % to % reps', v_min_t, v_max_t;
      end if;
    end if;
  end if;

  v_invite_days := least(greatest(coalesce((d->>'invite_accept_days')::integer, 3), 1), 30);
  v_invite_expires := least(v_ends, now() + make_interval(days => v_invite_days));

  if v_me = any(v_friends) then
    raise exception 'you are already in the battle';
  end if;
  if cardinality(v_friends) = 0 and not v_link then
    raise exception 'invite a friend or create an invite link';
  end if;
  if cardinality(v_friends) + 1 > v_max then
    raise exception 'too many players (max %)', v_max;
  end if;

  insert into public.challenges (created_by, mode, kind, metric, duration_s, attempts_allowed,
                              window_unit, duration_days, anchor_time_zone, target_reps, max_participants, invite_expires_at,
                              starts_at, ends_at, scoring_version)
  values (v_me, 'async', v_kind, v_metric, v_duration,
          case when v_kind = 'best_set' then coalesce((d->>'attempts_allowed')::smallint, 1) else null end,
          v_window, v_duration_days,
          case when v_kind in ('total', 'team', 'streak') then v_zone else null end,
          v_target, v_max,
          v_invite_expires,
          v_starts, v_ends, v_score)
  returning id into v_id;

  insert into public.challenge_participants (challenge_id, user_id, invited_by)
  select v_id, f, v_me from unnest(v_friends) f;

  if v_link then
    insert into public.challenge_invite_links (challenge_id, created_by, max_uses, expires_at)
    values (v_id, v_me,
            least(greatest(coalesce((p->>'linkMaxUses')::integer, (d->>'link_max_uses')::integer, 7), 1), 7, v_max - 1),
            v_invite_expires)
    returning token into v_token;
  end if;
  return jsonb_build_object('challengeId', v_id, 'inviteToken', v_token);
end $$;

-- Later invite links must expire with the challenge invite window. A live link
-- otherwise keeps finalize from expiring a still-pending challenge.
create or replace function public.create_invite_link(p_battle uuid, p_max_uses integer default null)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_me uuid := private.me();
  b public.challenges;
  v_token text;
  d jsonb := coalesce(public.setting('async_battle_defaults'), '{}');
begin
  select * into b from public.challenges where id = p_battle and created_by = v_me;
  if not found or b.status not in ('pending', 'active') or b.mode <> 'async'
     or now() >= b.invite_expires_at then
    raise exception 'battle not open';
  end if;
  insert into public.challenge_invite_links (challenge_id, created_by, max_uses, expires_at)
  values (b.id, v_me,
          least(greatest(coalesce(p_max_uses, (d->>'link_max_uses')::integer, 7), 1), 7, b.max_participants - 1),
          b.invite_expires_at)
  returning token into v_token;
  return v_token;
end $$;

create or replace function public.my_open_challenges()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_now timestamptz := now();
begin
  if v_me is null then
    raise exception 'not signed in';
  end if;
  return (
    with mine as (
      select b.*, p.status as my_status, p.streak_floor_reps,
             p.user_id as my_user_id
        from public.challenges b
        join public.challenge_participants p on p.challenge_id = b.id and p.user_id = v_me
       where b.status in ('pending', 'active')
         and p.status in ('invited', 'accepted')
    ), standings as (
      select st.*
        from mine m
        left join lateral private.challenge_rows(m.id) st on true
    ), scored as (
      select m.*,
             l.valid_reps as my_reps,
             l.attempts_used,
             l.rank as my_rank,
             l.eliminated_on,
             l.team_total,
             l.team_target,
             l.days_survived,
             l.participant_status as standing_status
        from mine m
        left join standings l
          on l.challenge_id = m.id and l.user_id = v_me
    ), leaders as (
      select distinct on (s.id)
             s.id,
             l.user_id as leader_user_id,
             pr.username as leader_username,
             pr.display_name as leader_display_name,
             l.valid_reps as leader_reps,
             l.rank as leader_rank,
             (select count(*) from standings d
               where d.challenge_id = s.id and d.rank = 1 and d.participant_status = 'accepted') as first_place_count
        from scored s
        left join standings l
          on l.challenge_id = s.id and l.rank = 1 and l.participant_status = 'accepted'
        left join public.profiles pr on pr.id = l.user_id
       order by s.id, (l.user_id = v_me) desc, pr.username nulls last
    ), people as (
      select s.id,
             jsonb_agg(jsonb_build_object(
               'userId', cp.user_id,
               'username', pr.username,
               'displayName', pr.display_name,
               'status', cp.status,
               'isMe', cp.user_id = v_me
             ) order by (cp.user_id = v_me) desc, pr.username) as people,
             (select jsonb_build_object(
                'userId', op.user_id,
                'displayName', private.person_label(opr.username, opr.display_name)
              )
                from public.challenge_participants op
                join public.profiles opr on opr.id = op.user_id
               where op.challenge_id = s.id and op.user_id <> v_me
                 and op.status in ('invited', 'accepted')
               order by opr.username
               limit 1) as primary_opponent,
             (select count(*) from public.challenge_participants op
               where op.challenge_id = s.id and op.user_id <> v_me
                 and op.status in ('invited', 'accepted')) as other_count,
             (select coalesce(jsonb_agg(jsonb_build_object(
                'userId', op.user_id,
                'displayName', opr.display_name,
                'username', opr.username,
                'status', op.status
              ) order by lower(coalesce(nullif(trim(opr.display_name), ''), opr.username)) nulls last,
                        opr.username, op.user_id), '[]'::jsonb)
                from public.challenge_participants op
                join public.profiles opr on opr.id = op.user_id
               where op.challenge_id = s.id and op.user_id <> v_me
                 and op.status in ('invited', 'accepted')) as opponents,
             (select coalesce(jsonb_agg(jsonb_build_object(
                'userId', op.user_id,
                'displayName', private.person_label(opr.username, opr.display_name)
              ) order by lower(coalesce(nullif(trim(opr.display_name), ''), opr.username)) nulls last,
                        opr.username, op.user_id), '[]'::jsonb)
                from public.challenge_participants op
                join public.profiles opr on opr.id = op.user_id
               where op.challenge_id = s.id and op.user_id <> v_me
                 and op.status = 'invited') as pending_invitees,
             exists (
               select 1 from public.challenge_participants op
                where op.challenge_id = s.id and op.user_id <> v_me and op.status = 'invited'
             ) as has_pending_invitee
        from scored s
        join public.challenge_participants cp on cp.challenge_id = s.id
        left join public.profiles pr on pr.id = cp.user_id
       group by s.id
    ), marked as (
      select s.*,
             p.people,
             p.primary_opponent,
             p.other_count,
             p.opponents,
             p.pending_invitees,
             (p.has_pending_invitee and s.status in ('pending', 'active')) as pending_acceptance,
             (s.my_status = 'accepted' and s.status = 'pending' and p.has_pending_invitee) as waiting_to_accept,
             ld.leader_user_id,
             ld.leader_display_name,
             ld.leader_reps,
             ld.first_place_count,
             (s.my_status = 'invited' and s.status in ('pending', 'active') and s.invite_expires_at > v_now) as needs_response,
             (s.starts_at is null or s.starts_at <= v_now) and (s.ends_at is null or s.ends_at > v_now) as window_open,
             (s.status = 'active' and s.ends_at is not null and s.ends_at <= v_now) as awaiting_result
        from scored s
        join people p on p.id = s.id
        left join leaders ld on ld.id = s.id
    ), opinions as (
      select m.*,
             case
               when m.my_status <> 'accepted' then false
               when not m.window_open then false
               when m.kind = 'best_set' then
                 coalesce(m.attempts_used, 0) < coalesce(m.attempts_allowed, 1)
               when m.kind = 'total' then true
               when m.kind = 'team' then
                 coalesce(m.team_target, m.target_reps, 0) > 0
                 and coalesce(m.team_total, 0) < coalesce(m.team_target, m.target_reps)
               when m.kind = 'streak' then
                 m.eliminated_on is null
                 and coalesce(private.today_streak_reps(m.id, v_me), 0) < coalesce(m.streak_floor_reps, 1)
               else false
             end as can_do_push_ups
        from marked m
    ), shaped as (
      select o.*,
             ((o.can_do_push_ups or o.needs_response) and not o.waiting_to_accept) as in_action,
             greatest(0, floor(extract(epoch from (
               case when o.waiting_to_accept then o.invite_expires_at else o.ends_at end - v_now
             ))))::int as time_left_s,
             private.challenge_title(o.id) as base_title,
             case
               when o.needs_response then 'accept_decline'
               when o.can_do_push_ups and o.kind = 'best_set' then 'play'
               when o.can_do_push_ups then 'start_set'
               else 'none'
             end as cta_type,
             case
               when o.waiting_to_accept then 'waiting_to_accept'
               when o.needs_response then 'invited_you'
               when o.awaiting_result then 'awaiting_result'
               when o.kind = 'best_set' and o.can_do_push_ups then 'play'
               when o.kind = 'best_set' then 'waiting_on'
               when o.kind = 'total' and o.can_do_push_ups and o.leader_user_id is null then 'start'
               when o.kind = 'total' and o.first_place_count > 1 and o.my_rank = 1 then 'tied'
               when o.kind = 'total' and o.leader_user_id = v_me then 'you_lead'
               when o.kind = 'total' and o.leader_user_id is not null then 'behind'
               when o.kind = 'team' and o.can_do_push_ups then 'contribute'
               when o.kind = 'team' then 'goal_done'
               when o.kind = 'streak' and o.can_do_push_ups then 'streak_today'
               when o.kind = 'streak' then 'goal_done_today'
               else 'waiting_on'
             end as status_key
        from opinions o
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'challengeId', s.id,
      'kind', s.kind,
      'title', case
        when s.needs_response then
          coalesce((s.primary_opponent->>'displayName'), 'Someone') || ' invited you'
        when s.kind = 'best_set' and s.primary_opponent is not null and s.other_count = 1 then
          'Best set vs ' || (s.primary_opponent->>'displayName')
        else s.base_title
      end,
      'status', s.status,
      'myParticipantStatus', s.my_status,
      'startsAt', s.starts_at,
      'endsAt', s.ends_at,
      'timeLeftS', s.time_left_s,
      'timeLeftAmount', case
        when s.time_left_s >= 86400 then (s.time_left_s / 86400)
        when s.time_left_s >= 3600 then (s.time_left_s / 3600)
        else greatest(s.time_left_s / 60, 1)
      end,
      'timeLeftUnit', case
        when s.ends_at is null then null
        when s.time_left_s >= 86400 then 'day'
        when s.time_left_s >= 3600 then 'hour'
        when s.time_left_s > 0 then 'minute'
        else 'minute'
      end,
      'canDoPushUps', s.can_do_push_ups,
      'needsResponse', s.needs_response,
      'isMyTurn', s.in_action,
      'turnReason', case
        when s.needs_response then 'invite'
        when s.cta_type = 'play' then 'play'
        when s.status_key = 'behind' then 'behind'
        when s.status_key = 'start' then 'start'
        when s.status_key = 'contribute' then 'contribute'
        when s.status_key = 'streak_today' then 'streak_today'
        else null
      end,
      'ctaType', s.cta_type,
      'ctaLabel', case s.cta_type
        when 'play' then 'Play'
        when 'start_set' then 'Start a set'
        else null
      end,
      'statusKey', s.status_key,
      'statusLabel', case s.status_key
        when 'waiting_to_accept' then null
        when 'invited_you' then s.base_title
        when 'awaiting_result' then 'Ended · Results soon'
        when 'tied' then 'Tied'
        when 'you_lead' then 'You lead'
        when 'behind' then private.person_label(null, s.leader_display_name) || ' leads'
        when 'contribute' then coalesce(s.team_total, 0)::text || ' of ' || coalesce(s.team_target, s.target_reps, 0)::text
        when 'goal_done' then coalesce(s.team_total, 0)::text || ' of ' || coalesce(s.team_target, s.target_reps, 0)::text
        when 'streak_today' then
          'Day ' || (coalesce(s.days_survived, 0) + 1)::text || ' of ' ||
          coalesce(round(extract(epoch from (s.ends_at - s.starts_at)) / 86400)::int, 0)::text
        when 'goal_done_today' then
          'Day ' || (coalesce(s.days_survived, 0) + 1)::text || ' of ' ||
          coalesce(round(extract(epoch from (s.ends_at - s.starts_at)) / 86400)::int, 0)::text
        when 'play' then
          case when coalesce((
            select max(l.valid_reps) from standings l
             where l.challenge_id = s.id and l.user_id <> v_me and coalesce(l.attempts_used, 0) > 0
          ), 0) > 0
          then (
            select max(l.valid_reps)::text from standings l
             where l.challenge_id = s.id and l.user_id <> v_me and coalesce(l.attempts_used, 0) > 0
          ) || ' to beat'
          else null end
        when 'waiting_on' then
          'Waiting on ' || coalesce((s.primary_opponent->>'displayName'), 'others')
        else null
      end,
      'sortRank', case
        when s.needs_response then 0
        when s.in_action then 1
        when s.waiting_to_accept then 2
        else 3
      end,
      'pendingAcceptance', s.pending_acceptance,
      'pendingInvitees', coalesce(s.pending_invitees, '[]'::jsonb),
      'opponents', coalesce(s.opponents, '[]'::jsonb),
      'inviteExpiresAt', s.invite_expires_at,
      'myValidReps', s.my_reps,
      'leaderUserId', s.leader_user_id,
      'leaderDisplayName', s.leader_display_name,
      'leaderReps', s.leader_reps,
      'waitingOn', case when not s.in_action then
        (select coalesce(jsonb_agg(jsonb_build_object(
           'userId', cp.user_id,
           'displayName', private.person_label(pr.username, pr.display_name)
         )), '[]'::jsonb)
           from public.challenge_participants cp
           left join public.profiles pr on pr.id = cp.user_id
          where cp.challenge_id = s.id and cp.user_id <> v_me
            and cp.status in ('invited', 'accepted'))
      else '[]'::jsonb end,
      'people', s.people,
      'teamTotal', s.team_total,
      'teamTarget', coalesce(s.team_target, s.target_reps),
      'streakDay', case when s.kind = 'streak' then coalesce(s.days_survived, 0) + 1 else null end,
      'streakLength', case when s.kind = 'streak' then
        round(extract(epoch from (s.ends_at - s.starts_at)) / 86400)::int
      else null end,
      'progressFrac', case
        when s.kind = 'team' and coalesce(s.team_target, s.target_reps, 0) > 0 then
          least(1, coalesce(s.team_total, 0)::numeric / coalesce(s.team_target, s.target_reps))
        when s.kind = 'streak' and s.starts_at is not null and s.ends_at is not null then
          least(1, (coalesce(s.days_survived, 0) + 1)::numeric /
            nullif(round(extract(epoch from (s.ends_at - s.starts_at)) / 86400), 0))
        else null
      end,
      'primaryOpponentUserId', s.primary_opponent->>'userId',
      'primaryOpponentDisplayName', s.primary_opponent->>'displayName',
      'awaitingResult', s.awaiting_result,
      'durationDays', s.duration_days,
      'windowUnit', s.window_unit,
      'targetReps', s.target_reps
    ) order by case
                when s.needs_response then 0
                when s.in_action then 1
                when s.waiting_to_accept then 2
                else 3
              end,
              case when s.waiting_to_accept then s.invite_expires_at else s.ends_at end nulls last,
              s.created_at), '[]'::jsonb)
      from shaped s
  );
end $$;

revoke all on function public.my_open_challenges() from public, anon;
grant execute on function public.my_open_challenges() to authenticated;

create or replace function public.my_challenges(p_battle uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x->>'createdAt' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', b.id, 'mode', b.mode, 'kind', b.kind, 'windowUnit', b.window_unit,
      'durationDays', b.duration_days,
      'metric', b.metric, 'status', b.status,
      'durationS', b.duration_s, 'attemptsAllowed', b.attempts_allowed,
      'targetReps', b.target_reps, 'startsAt', b.starts_at,
      'maxParticipants', b.max_participants, 'minQuality', b.min_quality,
      'inviteExpiresAt', b.invite_expires_at, 'endsAt', b.ends_at, 'createdAt', b.created_at,
      'finishedAt', b.finished_at, 'createdBy', b.created_by,
      'locked', b.status = 'completed',
      'needsResponse', exists (
        select 1 from public.challenge_participants p
         where p.challenge_id = b.id and p.user_id = (select auth.uid())
           and p.status = 'invited' and b.status in ('pending', 'active')
      ),
      'pendingAcceptance', exists (
        select 1 from public.challenge_participants p
         where p.challenge_id = b.id and p.user_id is distinct from (select auth.uid())
           and p.status = 'invited' and b.status in ('pending', 'active')
      ),
      'pendingInvitees', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'userId', p.user_id,
                 'displayName', private.person_label(pr.username, pr.display_name)
               ) order by lower(coalesce(nullif(trim(pr.display_name), ''), pr.username)) nulls last,
                         pr.username, p.user_id), '[]'::jsonb)
          from public.challenge_participants p
          join public.profiles pr on pr.id = p.user_id
         where p.challenge_id = b.id and p.user_id is distinct from (select auth.uid())
           and p.status = 'invited'
      ),
      'opponents', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'userId', p.user_id,
                 'displayName', pr.display_name,
                 'username', pr.username,
                 'status', p.status
               ) order by lower(coalesce(nullif(trim(pr.display_name), ''), pr.username)) nulls last,
                         pr.username, p.user_id), '[]'::jsonb)
          from public.challenge_participants p
          join public.profiles pr on pr.id = p.user_id
         where p.challenge_id = b.id and p.user_id is distinct from (select auth.uid())
           and p.status in ('invited', 'accepted')
      ),
      'resultSubtitle', case
        when b.status = 'expired' then (
          case
            when (
              select count(*) from public.challenge_participants p
               where p.challenge_id = b.id and p.user_id is distinct from b.created_by
                 and p.status in ('expired', 'invited')
            ) > 1 then 'Not enough people accepted.'
            when exists (
              select 1 from public.challenge_participants p
               where p.challenge_id = b.id and p.user_id is distinct from b.created_by
                 and p.status in ('expired', 'invited', 'declined')
            ) then (
              select private.person_label(pr.username, pr.display_name) || ' didn''t accept.'
                from public.challenge_participants p
                join public.profiles pr on pr.id = p.user_id
               where p.challenge_id = b.id and p.user_id is distinct from b.created_by
                 and p.status in ('expired', 'invited', 'declined')
               order by lower(coalesce(nullif(trim(pr.display_name), ''), pr.username)) nulls last, pr.username
               limit 1
            )
            else null
          end
        )
        else null
      end,
      'detailLayout', case
        when b.kind = 'team' then 'team'
        when b.kind in ('best_set', 'total')
         and (select count(*) from public.challenge_participants p
               where p.challenge_id = b.id
                 and p.status in ('accepted', 'invited', 'forfeited')) = 2
        then 'head_to_head'
        else 'standings'
      end,
      'myOutcome', case
        when b.status in ('pending', 'active') then null
        when (select p.status from public.challenge_participants p
               where p.challenge_id = b.id and p.user_id = (select auth.uid())) = 'forfeited' then 'forfeit'
        when b.status = 'cancelled' then 'cancelled'
        when b.status = 'expired' then 'expired'
        when (select r.is_winner from public.challenge_results r
               where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'win'
        when (select r.rank = 1 and coalesce(r.is_winner, false) = false from public.challenge_results r
               where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'tie'
        when exists (select 1 from public.challenge_results r
                      where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'loss'
        else 'expired'
      end,
      'myOutcomeLabel', case
        when b.status in ('pending', 'active') then null
        when (select p.status from public.challenge_participants p
               where p.challenge_id = b.id and p.user_id = (select auth.uid())) = 'forfeited' then 'Forfeit'
        when b.status = 'cancelled' then 'Cancelled'
        when b.status = 'expired' then 'Expired'
        when (select r.is_winner from public.challenge_results r
               where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'Won'
        when (select r.rank = 1 and coalesce(r.is_winner, false) = false from public.challenge_results r
               where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'Tied'
        when exists (select 1 from public.challenge_results r
                      where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'Lost'
        else 'Expired'
      end,
      'resultTitle', case
        when b.status in ('pending', 'active') then null
        when (select p.status from public.challenge_participants p
               where p.challenge_id = b.id and p.user_id = (select auth.uid())) = 'forfeited' then 'Forfeit'
        when b.status = 'cancelled' then 'Cancelled'
        when b.status = 'expired' then 'Expired'
        when b.kind = 'team' and exists (
          select 1 from public.challenge_results r
           where r.challenge_id = b.id and r.user_id = (select auth.uid()) and r.is_winner
        ) then 'Goal reached'
        when b.kind = 'team' and exists (
          select 1 from public.challenge_results r
           where r.challenge_id = b.id and r.user_id = (select auth.uid())
        ) then 'Missed the goal'
        when (select r.is_winner from public.challenge_results r
               where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'You won'
        when (select r.rank = 1 and coalesce(r.is_winner, false) = false from public.challenge_results r
               where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'Tied'
        when exists (select 1 from public.challenge_results r
                      where r.challenge_id = b.id and r.is_winner and r.user_id is distinct from (select auth.uid()))
        then (
          select coalesce(nullif(pr.display_name, ''), pr.username, 'They') || ' won'
            from public.challenge_results r
            join public.profiles pr on pr.id = r.user_id
           where r.challenge_id = b.id and r.is_winner
           limit 1
        )
        when exists (select 1 from public.challenge_results r
                      where r.challenge_id = b.id and r.user_id = (select auth.uid())) then 'Finished'
        else 'Expired'
      end,
      'resultCrowned', case
        when b.status <> 'completed' then false
        when (select p.status from public.challenge_participants p
               where p.challenge_id = b.id and p.user_id = (select auth.uid())) = 'forfeited' then false
        when (select r.is_winner from public.challenge_results r
               where r.challenge_id = b.id and r.user_id = (select auth.uid())) then true
        when exists (select 1 from public.challenge_results r
                      where r.challenge_id = b.id and r.is_winner) then true
        else false
      end,
      'resultShowcaseUserId', case
        when b.status in ('pending', 'active') then null
        when (select r.is_winner from public.challenge_results r
               where r.challenge_id = b.id and r.user_id = (select auth.uid())) then (select auth.uid())
        when exists (select 1 from public.challenge_results r
                      where r.challenge_id = b.id and r.is_winner)
        then (select r.user_id from public.challenge_results r
               where r.challenge_id = b.id and r.is_winner limit 1)
        else (select auth.uid())
      end,
      'participants', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'userId', p.user_id, 'username', pr.username, 'displayName', pr.display_name,
                 'status', p.status, 'isMe', p.user_id = (select auth.uid()),
                 'attemptsUsed', coalesce(s.attempts_used, 0),
                 'validReps', s.valid_reps, 'metricValue', s.metric_value, 'avgDepthPct', s.avg_depth_pct,
                 'tempoScore', s.tempo_score, 'rank', s.rank, 'isWinner', coalesce(s.is_winner, false),
                 'streakFloorReps', p.streak_floor_reps,
                 'daysSurvived', s.days_survived,
                 'eliminatedOn', s.eliminated_on,
                 'teamTotal', s.team_total,
                 'teamTarget', s.team_target)
               order by s.rank nulls last, pr.username), '[]'::jsonb)
          from public.challenge_participants p
          left join public.profiles pr on pr.id = p.user_id
          left join private.challenge_rows(b.id) s on s.user_id = p.user_id
         where p.challenge_id = b.id),
      'inviteLinks', case when b.created_by = (select auth.uid()) then (
        select coalesce(jsonb_agg(jsonb_build_object('token', l.token, 'maxUses', l.max_uses,
                 'expiresAt', l.expires_at,
                 'uses', (select count(*) from public.challenge_participants u where u.invite_link_token = l.token))
               order by l.created_at desc), '[]'::jsonb)
          from public.challenge_invite_links l
         where l.challenge_id = b.id and l.revoked_at is null and l.expires_at > now()) else '[]'::jsonb end
    ) as x
      from public.challenges b
     where exists (select 1 from public.challenge_participants me
                    where me.challenge_id = b.id and me.user_id = (select auth.uid()))
       and (case when p_battle is null
                 then b.status in ('pending', 'active') or b.finished_at > now() - interval '30 days'
                 else b.id = p_battle end)
     order by b.created_at desc
     limit 50) t;
$$;

create or replace function public.finalize_challenges()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n int := 0;
  r record;
  done boolean;
  entrants int;
  v_grace interval := make_interval(secs => least(greatest(coalesce((public.setting('upload_grace_s'))::text::integer, 900), 0), 86400));
  v_still int;
  v_out int;
  v_team integer;
  v_day_closed boolean;
begin
  -- responded_at must be set: battle_participants_check requires it once status leaves invited.
  update public.challenge_participants bp
     set status = 'expired',
         responded_at = coalesce(bp.responded_at, now())
    from public.challenges b
   where b.id = bp.challenge_id and bp.status = 'invited' and b.invite_expires_at <= now();

  update public.challenges set status = 'expired', finished_at = now()
   where status = 'pending' and invite_expires_at <= now()
     and not exists (select 1 from public.challenge_participants p
                      where p.challenge_id = challenges.id and p.status = 'accepted'
                        and p.user_id is distinct from challenges.created_by)
     and not exists (select 1 from public.challenge_invite_links l
                      where l.challenge_id = challenges.id and l.revoked_at is null and l.expires_at > now());

  update public.challenges set status = 'expired', finished_at = now()
   where status = 'pending' and ends_at is not null and ends_at <= now();

  for r in select * from public.challenges where status = 'active' for update skip locked loop
    v_still := 0;
    v_out := 0;
    v_team := 0;
    v_day_closed := false;
    if r.kind = 'streak' then
      select count(*) filter (where l.participant_status = 'accepted' and l.eliminated_on is null),
             count(*) filter (where l.eliminated_on is not null)
        into v_still, v_out
        from public.challenge_standings_live l
       where l.challenge_id = r.id;
      v_day_closed := now() > (
        (((r.starts_at at time zone coalesce(r.anchor_time_zone, 'UTC'))::date + 1)::timestamp
          at time zone coalesce(r.anchor_time_zone, 'UTC')) + v_grace);
    elsif r.kind = 'team' then
      select coalesce(max(l.team_total), 0) into v_team
        from public.challenge_standings_live l
       where l.challenge_id = r.id;
    end if;
    done := case
      when r.mode = 'live' and r.starts_at is null then
        now() > r.activated_at + interval '15 minutes'
      when r.mode = 'live' then
        (
          now() > r.starts_at + make_interval(secs => coalesce(r.duration_s, 600)) + v_grace
          or not exists (select 1 from public.challenge_participants p where p.challenge_id = r.id and p.status = 'accepted'
                           and not exists (select 1 from public.sets s where s.challenge_id = r.id and s.user_id = p.user_id)))
      when r.kind = 'best_set' then
        now() > r.ends_at + v_grace
        or (not exists (select 1 from public.challenge_participants p where p.challenge_id = r.id and p.status = 'accepted'
                         and (select count(*) from public.sets s where s.challenge_id = r.id and s.user_id = p.user_id) < r.attempts_allowed)
            and not exists (select 1 from public.challenge_participants p where p.challenge_id = r.id and p.status = 'invited')
            and not exists (select 1 from public.challenge_invite_links l
                             where l.challenge_id = r.id and l.revoked_at is null and l.expires_at > now()
                               and (select count(*) from public.challenge_participants u where u.invite_link_token = l.token) < l.max_uses
                               and (select count(*) from public.challenge_participants u
                                     where u.challenge_id = r.id and u.status in ('invited', 'accepted')) < r.max_participants))
      when r.kind = 'total' then now() > r.ends_at + v_grace
      when r.kind = 'streak' then
        now() > r.ends_at + v_grace
        or v_still = 0
        or (v_still = 1 and v_out >= 1 and v_day_closed)
      when r.kind = 'team' then
        now() > r.ends_at + v_grace
        or v_team >= r.target_reps
      else false
    end;
    if done then
      if r.kind = 'best_set' then
        select count(distinct user_id) into entrants from public.sets where challenge_id = r.id;
      else
        select count(*) into entrants from public.challenge_participants
         where challenge_id = r.id and status in ('accepted', 'forfeited');
      end if;
      update public.challenges
         set status = case when entrants >= 2 then 'completed'::public.challenge_status else 'expired'::public.challenge_status end,
             finished_at = now()
       where id = r.id;
      if entrants >= 2 then
        insert into public.challenge_results (challenge_id, user_id, participant_status, best_set_id,
               valid_reps, avg_depth_pct, tempo_score, metric_value, rank, is_winner,
               metric, scoring_version, attempts_used, kind,
               days_survived, eliminated_on, team_total, team_target)
        select l.challenge_id, l.user_id, l.participant_status, l.best_set_id,
               l.valid_reps, l.avg_depth_pct, l.tempo_score, l.metric_value, l.rank,
               case
                 when r.kind = 'best_set' then
                   (l.metric_value is not null and l.rank = 1
                    and (select count(*) from public.challenge_standings_live d
                          where d.challenge_id = r.id and d.rank = 1) = 1)
                 when r.kind = 'team' then
                   (l.participant_status = 'accepted' and coalesce(l.team_total, 0) >= r.target_reps)
                 when r.kind = 'streak' then
                   (l.participant_status = 'accepted' and l.rank = 1
                    and (select count(*) from public.challenge_standings_live d
                          where d.challenge_id = r.id and d.rank = 1) = 1)
                 else
                   (l.participant_status = 'accepted' and l.metric_value is not null and l.rank = 1
                    and (select count(*) from public.challenge_standings_live d
                          where d.challenge_id = r.id and d.rank = 1 and d.participant_status = 'accepted') = 1)
               end,
               coalesce(r.metric, 'rep_count'), r.scoring_version, l.attempts_used, r.kind,
               l.days_survived, l.eliminated_on, l.team_total, l.team_target
          from public.challenge_standings_live l
         where l.challenge_id = r.id
           and l.participant_status in ('accepted', 'forfeited');
      end if;
      n := n + 1;
    end if;
  end loop;

  perform private.queue_reminders();
  perform private.queue_personal_nudges();
  return n;
end $$;
