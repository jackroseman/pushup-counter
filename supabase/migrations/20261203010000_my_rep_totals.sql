-- Week, Month and Year chart totals (issues #156, #157, #158).
-- One RPC returns the buckets and the period total for the signed-in user, so the app only draws them
-- and the number on a chart is the same number the day totals and Lifetime add up to.
--   week  : the 7 days Monday to Sunday of the current week
--   month : every day of the current month
--   year  : the 12 months of the current year
-- "Current" is the user's profile time zone, like my_progress. Each set lands on its own local date
-- (recorded_time_zone), the same rule as daily_totals. Deleted sets are gone from public.sets, so they
-- are not counted. security invoker: the sets policy is the privacy boundary, as in my_progress.
create or replace function public.my_rep_totals(p_range text)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v_user  uuid := auth.uid();
  v_zone  text;
  v_today date;
  v_from  date;
  v_to    date;   -- exclusive
  v_buckets jsonb;
  v_total integer;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if p_range is null or p_range not in ('week', 'month', 'year') then
    raise exception 'range must be week, month or year' using errcode = '22023';
  end if;
  select coalesce(nullif(btrim(time_zone), ''), 'UTC') into v_zone from public.profiles where id = v_user;
  if not found then raise exception 'pick a username first'; end if;
  v_today := (now() at time zone v_zone)::date;

  if p_range = 'week' then
    v_from := (v_today - (extract(isodow from v_today)::integer - 1))::date;
    v_to := v_from + 7;
    select jsonb_agg(jsonb_build_object('key', d::date::text, 'reps', coalesce(t.counted_reps, 0)) order by d)
      into v_buckets
    from generate_series(v_from, v_to - 1, interval '1 day') d
    left join public.daily_totals t on t.user_id = v_user and t.local_date = d::date;
  elsif p_range = 'month' then
    v_from := date_trunc('month', v_today)::date;
    v_to := (v_from + interval '1 month')::date;
    select jsonb_agg(jsonb_build_object('key', d::date::text, 'reps', coalesce(t.counted_reps, 0)) order by d)
      into v_buckets
    from generate_series(v_from, v_to - 1, interval '1 day') d
    left join public.daily_totals t on t.user_id = v_user and t.local_date = d::date;
  else
    v_from := date_trunc('year', v_today)::date;
    v_to := (v_from + interval '1 year')::date;
    select jsonb_agg(jsonb_build_object('key', to_char(m, 'YYYY-MM'), 'reps', coalesce(t.counted_reps, 0)) order by m)
      into v_buckets
    from generate_series(v_from, v_to - 1, interval '1 month') m
    left join (
      select date_trunc('month', local_date)::date as month_start, sum(counted_reps)::integer as counted_reps
      from public.daily_totals
      where user_id = v_user and local_date >= v_from and local_date < v_to
      group by 1
    ) t on t.month_start = m::date;
  end if;

  select coalesce(sum(counted_reps), 0)::integer into v_total
  from public.daily_totals
  where user_id = v_user and local_date >= v_from and local_date < v_to;

  return jsonb_build_object('range', p_range, 'today', v_today::text, 'timeZone', v_zone, 'total', v_total, 'buckets', v_buckets);
end $$;

revoke all on function public.my_rep_totals(text) from public, anon, authenticated;
grant execute on function public.my_rep_totals(text) to authenticated;
