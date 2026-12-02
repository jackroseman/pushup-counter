-- Drop the Improvement league board and its notifications (issue #124).
-- The weekly friends league ranks by this week's total reps only.
-- my_league() still returns improvement: [] so older app builds can parse the
-- document. Remove that key once those builds are gone.

delete from public.app_settings where key = 'league_improvement_weights';

-- lead_set reads league_board columns, so drop it first.
drop function if exists private.lead_set(uuid, timestamptz, integer, integer);
drop function if exists private.league_board(uuid, timestamptz);

create function private.league_board(p_user uuid, p_as_of timestamptz)
returns table (
  user_id uuid,
  week_start date,
  reps integer,
  total_rank integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_grace integer;
begin
  if p_user is null then return; end if;
  v_grace := least(greatest(coalesce((public.setting('upload_grace_s'))::text::integer, 900), 0), 86400);

  return query
  with members as (
    select pr.id,
           coalesce(nullif(btrim(pr.time_zone), ''), 'UTC') as zone
    from public.profiles pr
    where pr.id = p_user
       or exists (
         select 1 from public.friendships f
         where f.status = 'accepted'
           and least(f.user_low, f.user_high) = least(p_user, pr.id)
           and greatest(f.user_low, f.user_high) = greatest(p_user, pr.id)
       )
  ),
  clock as (
    select m.id, m.zone,
           (p_as_of at time zone m.zone)::date as today,
           ((p_as_of at time zone m.zone)::date
             - (extract(isodow from (p_as_of at time zone m.zone)::date)::int - 1))::date as week_start
    from members m
  ),
  eligible as (
    select s.user_id,
           s.recorded_time_zone,
           (s.started_at at time zone s.recorded_time_zone)::date as local_date,
           sm.good_or_better_reps as reps,
           s.received_at
    from public.sets s
    join public.set_metrics sm on sm.set_id = s.id
    join members mem on mem.id = s.user_id
  ),
  days as (
    select e.user_id, e.local_date, sum(e.reps)::int as reps
    from eligible e
    where e.received_at <= (
      ((e.local_date - (extract(isodow from e.local_date)::int - 1) + 7)::timestamp
        at time zone e.recorded_time_zone)
      + make_interval(secs => v_grace)
    )
    group by e.user_id, e.local_date
    having sum(e.reps) > 0
  ),
  scores as (
    select c.id as user_id, c.week_start,
           coalesce(sum(d.reps), 0)::int as reps
    from clock c
    left join days d
      on d.user_id = c.id
     and d.local_date >= c.week_start
     and d.local_date < c.week_start + 7
    group by c.id, c.week_start
  ),
  ranked as (
    select s.user_id, s.week_start, s.reps,
           rank() over (order by s.reps desc)::int as total_rank
    from scores s
  )
  select r.user_id, r.week_start, r.reps, r.total_rank
    from ranked r;
end $$;

-- The set that first put this friend strictly ahead of the recipient's current reps.
-- A week starts at zero, so a lead always has one.
create function private.lead_set(
  p_friend uuid,
  p_as_of timestamptz,
  p_mine_reps integer
)
returns table (total_set uuid)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_grace integer;
  v_week date;
  v_running integer := 0;
  s record;
begin
  v_grace := least(greatest(coalesce((public.setting('upload_grace_s'))::text::integer, 900), 0), 86400);
  select b.week_start into v_week
    from private.league_board(p_friend, p_as_of) b
   where b.user_id = p_friend;
  if v_week is null then
    total_set := null;
    return next;
    return;
  end if;

  for s in
    select st.id, sm.good_or_better_reps as reps
    from public.sets st
    join public.set_metrics sm on sm.set_id = st.id
    where st.user_id = p_friend
      and sm.good_or_better_reps > 0
      and (st.started_at at time zone st.recorded_time_zone)::date >= v_week
      and (st.started_at at time zone st.recorded_time_zone)::date < v_week + 7
      and st.received_at <= (
        (((st.started_at at time zone st.recorded_time_zone)::date
          - (extract(isodow from (st.started_at at time zone st.recorded_time_zone)::date)::int - 1) + 7)::timestamp
          at time zone st.recorded_time_zone)
        + make_interval(secs => v_grace)
      )
    order by st.started_at, st.id
  loop
    v_running := v_running + s.reps;
    if v_running > p_mine_reps then
      total_set := s.id;
      return next;
      return;
    end if;
  end loop;

  total_set := null;
  return next;
end $$;

create or replace function private.queue_personal_nudges()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  pal record;
  me record;
  led record;
  v_zone text;
  v_live timestamptz;
  v_today date;
  v_week date;
  v_local time;
  pref record;
  v_due timestamptz;
begin
  -- Daily reminder: a goal, a real target, no counted reps yet, and a push token.
  -- Someone without a token gets the on-phone reminder instead.
  for r in
    select p.id
    from public.profiles p
    where exists (
      select 1 from public.push_tokens t
      join public.devices d on d.id = t.device_id
      where d.user_id = p.id and t.disabled_at is null
    )
  loop
    select * into pref from private.nudge_pref(r.id);
    select coalesce(nullif(btrim(time_zone), ''), 'UTC') into v_zone from public.profiles where id = r.id;
    v_today := (now() at time zone v_zone)::date;
    v_local := (now() at time zone v_zone)::time;
    v_week := (v_today - (extract(isodow from v_today)::int - 1));

    if pref.daily_nudge and v_local >= pref.nudge_local_time then
      if exists (
           select 1 from public.goal_for_date g
            where g.user_id = r.id and g.local_date = v_today
              and g.target_reps > 0 and g.rest = false
         )
         and coalesce((
           select dt.counted_reps from public.daily_totals dt
            where dt.user_id = r.id and dt.local_date = v_today
         ), 0) = 0
      then
        v_due := (v_today::timestamp + pref.nudge_local_time) at time zone v_zone;
        insert into private.notification_outbox (kind, user_id, dedupe_key, not_before)
        values ('daily_nudge', r.id, to_char(v_today, 'YYYY-MM-DD'), v_due)
        on conflict do nothing;
      end if;
    end if;

    if pref.weekly_recap
       and extract(isodow from v_today)::int = pref.recap_weekday
       and v_local >= pref.recap_local_time
    then
      v_due := (v_today::timestamp + pref.recap_local_time) at time zone v_zone;
      insert into private.notification_outbox (kind, user_id, dedupe_key, not_before)
      values ('weekly_recap', r.id, to_char(v_week, 'YYYY-MM-DD'), v_due)
      on conflict do nothing;
    end if;

    -- A pass is a set that crosses after this account's prefs exist. Someone who was
    -- already ahead when the feature went live does not get a backlog ping this week.
    if pref.pass_ping then
      select n.created_at into v_live from public.notification_prefs n where n.user_id = r.id;
      select * into me from private.league_board(r.id, now()) b where b.user_id = r.id;
      if v_live is not null and me.user_id is not null then
        for pal in
          select * from private.league_board(r.id, now()) b where b.user_id <> r.id
        loop
          if pal.reps > me.reps then
            select * into led from private.lead_set(pal.user_id, now(), me.reps);
            if led.total_set is not null
               and exists (
                 select 1 from public.sets s
                  where s.id = led.total_set and s.received_at >= v_live
               )
            then
              insert into private.notification_outbox (kind, user_id, actor_id, dedupe_key, not_before)
              values ('pass_ping', r.id, pal.user_id, 'total:' || to_char(me.week_start, 'YYYY-MM-DD'), now())
              on conflict do nothing;
            end if;
          end if;
        end loop;
      end if;
    end if;
  end loop;
end $$;

create or replace function public.my_recap_ranks(p_week date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_zone text;
  v_today date;
  v_current date;
  v_week date;
  v_as_of timestamptz;
  v_people integer;
  me record;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = v_user) then raise exception 'pick a username first'; end if;
  select coalesce(nullif(btrim(time_zone), ''), 'UTC') into v_zone from public.profiles where id = v_user;
  v_today := (now() at time zone v_zone)::date;
  v_current := (v_today - (extract(isodow from v_today)::int - 1));
  v_week := coalesce(p_week, v_current);
  if v_week = v_current then
    v_as_of := now();
  else
    v_as_of := ((v_week + 7)::timestamp at time zone v_zone);
  end if;
  select count(*) into v_people from private.league_board(v_user, v_as_of);
  select * into me from private.league_board(v_user, v_as_of) b where b.user_id = v_user;
  if me.user_id is null then return null; end if;
  return jsonb_build_object(
    'weekStart', v_week,
    'totalRank', me.total_rank,
    'friends', v_people >= 2
  );
end $$;

create or replace function private.pass_facts(p_user uuid, p_actor uuid, p_dedupe text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_board text := split_part(p_dedupe, ':', 1);
  v_week date;
  v_zone text;
  v_current date;
  v_as_of timestamptz;
  me record;
  pal record;
begin
  if v_board is distinct from 'total' then return null; end if;
  if split_part(p_dedupe, ':', 2) !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  v_week := split_part(p_dedupe, ':', 2)::date;
  select coalesce(nullif(btrim(time_zone), ''), 'UTC') into v_zone from public.profiles where id = p_user;
  v_current := ((now() at time zone v_zone)::date - (extract(isodow from (now() at time zone v_zone)::date)::int - 1));
  if v_week = v_current then v_as_of := now();
  else v_as_of := ((v_week + 7)::timestamp at time zone v_zone);
  end if;
  select * into me from private.league_board(p_user, v_as_of) b where b.user_id = p_user;
  select * into pal from private.league_board(p_user, v_as_of) b where b.user_id = p_actor;
  if me.user_id is null or pal.user_id is null then return null; end if;
  return jsonb_build_object(
    'board', 'total',
    'theirs', pal.reps,
    'mine', me.reps
  );
end $$;

create or replace function private.recap_facts(p_user uuid, p_dedupe text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_week date;
  v_zone text;
  v_current date;
  v_as_of timestamptz;
  v_reps integer;
  v_hit integer;
  v_scheduled integer;
begin
  if p_dedupe !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  v_week := p_dedupe::date;
  select coalesce(nullif(btrim(time_zone), ''), 'UTC') into v_zone from public.profiles where id = p_user;
  v_current := ((now() at time zone v_zone)::date - (extract(isodow from (now() at time zone v_zone)::date)::int - 1));
  if v_week = v_current then v_as_of := now();
  else v_as_of := ((v_week + 7)::timestamp at time zone v_zone);
  end if;
  select coalesce(sum(dt.counted_reps), 0) into v_reps
    from public.daily_totals dt
   where dt.user_id = p_user and dt.local_date >= v_week and dt.local_date < v_week + 7;
  select count(*) filter (where g.target_reps > 0),
         count(*) filter (where g.target_reps > 0 and g.local_date <= (v_as_of at time zone v_zone)::date
                            and coalesce(dt.counted_reps, 0) >= g.target_reps)
    into v_scheduled, v_hit
    from public.goal_for_date g
    left join public.daily_totals dt on dt.user_id = g.user_id and dt.local_date = g.local_date
   where g.user_id = p_user and g.local_date >= v_week and g.local_date < v_week + 7;
  return jsonb_build_object(
    'reps', coalesce(v_reps, 0),
    'goalDaysHit', coalesce(v_hit, 0),
    'goalDaysScheduled', coalesce(v_scheduled, 0)
  );
end $$;

create or replace function public.my_league()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user   uuid := auth.uid();
  v_grace  integer;
  v_zone   text;
  v_week   date;
  v_people integer;
  v_doc    jsonb;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = v_user) then raise exception 'pick a username first'; end if;

  v_grace := least(greatest(coalesce((public.setting('upload_grace_s'))::text::integer, 900), 0), 86400);

  select coalesce(nullif(btrim(time_zone), ''), 'UTC') into v_zone from public.profiles where id = v_user;
  v_week := ((now() at time zone v_zone)::date - (extract(isodow from (now() at time zone v_zone)::date)::int - 1));

  -- Headcount is fixed before the board is built, so a two-person tie can share a crown.
  select count(*) into v_people from (
    select p.id
    from public.profiles p
    where p.id = v_user
       or exists (
         select 1 from public.friendships f
         where f.status = 'accepted'
           and least(f.user_low, f.user_high) = least(v_user, p.id)
           and greatest(f.user_low, f.user_high) = greatest(v_user, p.id)
       )
  ) people;

  with members as (
    select p.id, p.username, p.display_name,
           coalesce(nullif(btrim(p.time_zone), ''), 'UTC') as zone
    from public.profiles p
    where p.id = v_user
       or exists (
         select 1 from public.friendships f
         where f.status = 'accepted'
           and least(f.user_low, f.user_high) = least(v_user, p.id)
           and greatest(f.user_low, f.user_high) = greatest(v_user, p.id)
       )
  ),
  clock as (
    select m.*,
           (now() at time zone m.zone)::date as today,
           ((now() at time zone m.zone)::date
             - (extract(isodow from (now() at time zone m.zone)::date)::int - 1))::date as week_start
    from members m
  ),
  eligible as (
    select s.user_id,
           s.recorded_time_zone,
           (s.started_at at time zone s.recorded_time_zone)::date as local_date,
           m.good_or_better_reps as reps,
           s.received_at
    from public.sets s
    join public.set_metrics m on m.set_id = s.id
    join members mem on mem.id = s.user_id
  ),
  days as (
    select e.user_id, e.local_date, sum(e.reps)::int as reps
    from eligible e
    where e.received_at <= (
      ((e.local_date - (extract(isodow from e.local_date)::int - 1) + 7)::timestamp
        at time zone e.recorded_time_zone)
      + make_interval(secs => v_grace)
    )
    group by e.user_id, e.local_date
    having sum(e.reps) > 0
  ),
  week_reps as (
    select c.id as user_id,
           ref.week_start,
           ref.is_current,
           coalesce(sum(d.reps), 0)::int as reps
    from clock c
    cross join lateral (
      values
        (c.week_start, true),
        ((c.week_start - 7)::date, false)
    ) as ref(week_start, is_current)
    left join days d
      on d.user_id = c.id
     and d.local_date >= ref.week_start
     and d.local_date < ref.week_start + 7
    group by c.id, ref.week_start, ref.is_current
  ),
  current_ranked as (
    select wr.user_id, wr.reps,
           rank() over (order by wr.reps desc)::int as total_rank
    from week_reps wr
    where wr.is_current
  ),
  prev_ranked as (
    select wr.user_id,
           rank() over (order by wr.reps desc)::int as total_rank
    from week_reps wr
    where not wr.is_current
  ),
  board_rows as (
    select c.id, c.username::text as username, c.display_name,
           cr.reps, cr.total_rank,
           (v_people >= 2 and pr.total_rank = 1) as total_crown
    from clock c
    join current_ranked cr on cr.user_id = c.id
    join prev_ranked pr on pr.user_id = c.id
  )
  select jsonb_build_object(
    'weekStart', v_week,
    'weekEnd', (v_week + 7),
    'timeZone', v_zone,
    'total', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', id,
        'username', username,
        'displayName', display_name,
        'reps', reps,
        'rank', total_rank,
        'crownedLastWeek', total_crown
      ) order by total_rank, username)
      from board_rows
    ), '[]'::jsonb),
    -- Empty on purpose: older builds require this key. Do not drop it yet.
    'improvement', '[]'::jsonb
  ) into v_doc;

  return v_doc;
end $$;

-- Recreated helpers must not regain PUBLIC execute (rfc/0003).
revoke all on function private.league_board(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.lead_set(uuid, timestamptz, integer) from public, anon, authenticated;
