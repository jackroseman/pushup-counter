-- RFC 0007: shared idle auto-end for ordinary sets and max-reps attempts.
-- Two top-level durations replace async_battle_defaults.max_reps_idle_end_s.

insert into public.app_settings (key, value, description) values
  (
    'set_idle_warn_after_s',
    '3',
    'Seconds after the last counted rep before the idle countdown starts. Ordinary sets and max-reps attempts share this value.'
  ),
  (
    'set_idle_countdown_s',
    '5',
    'Seconds the idle countdown runs before the set ends through the End set path. Ordinary sets and max-reps attempts share this value.'
  )
on conflict (key) do nothing;

update public.app_settings
set
  value = value - 'max_reps_idle_end_s',
  description = 'Async battles: deadlines, timed presets, attempts, max-reps cap (max_reps_cap_s), '
    || 'claim_set_max_age_s (how recently a solo set must have ended to be used as the creator''s attempt), '
    || 'and multi-day window length in days.'
where key = 'async_battle_defaults';
