-- Pending Most reps (and other rows the viewer can still act on) stay on Your turn.
-- needsAction is true when it is the caller's turn or they have an invite to accept.
-- The Not accepted pill stays a badge and does not decide turn status.
-- Best-set titles stay 'Best set' (same as 20261201053000) so this replace does not revert that fix.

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
             (o.can_do_push_ups or o.needs_response) as in_action,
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
      'needsAction', s.in_action,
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
