-- Drop the empty improvement: [] compatibility key from my_league() (issue #127).
-- Merge only after every active app already accepts a missing key (the #128 client).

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
    ), '[]'::jsonb)
  ) into v_doc;

  return v_doc;
end $$;

revoke all on function public.my_league() from public, anon, authenticated;
grant execute on function public.my_league() to authenticated;
