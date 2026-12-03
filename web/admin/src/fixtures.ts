// Test-only sample replies, shaped like the admin functions' JSON. Used by unit tests and Playwright mocks.
export const SAMPLE = {
  overview: { as_of: '2026-12-03', time_zone: 'America/New_York', days: 30, total_users: 1234, new_users_week: 12, new_users: 56, active_today: 21, active_week: 98, active_month: 321, sets_total: 9999, reps_total: 88888, sets_today: 77, reps_today: 1500, sets: 4321, reps: 65432 },
  daily: { time_zone: 'America/New_York', days: 3, from: '2026-12-01', to: '2026-12-03', rows: [
    { day: '2026-12-01', active_users: 10, sets: 30, reps: 400, new_users: 2 },
    { day: '2026-12-02', active_users: 15, sets: 45, reps: 610, new_users: 3 },
    { day: '2026-12-03', active_users: 21, sets: 77, reps: 1500, new_users: 4 } ] },
  sync_health: { accepted: 4000, first_try: 3500, reported_attempts: 3900, first_try_percent: 89.7, average_attempts: 1.3, wait_median_s: 42, wait_slowest_s: 7200, arrived_over_1h: 9, rejected: 6, rejected_open: 2,
    rejected_by_reason: [{ reason: 'too_many_reps', sets: 4 }, { reason: 'stale', sets: 2 }],
    by_app_version: [{ app_version: '1.2.0', accepted: 3000, first_try: 2800, reported_attempts: 3000, rejected: 4 }, { app_version: 'unknown', accepted: 1000, first_try: 700, reported_attempts: 900, rejected: 2 }] },
  retention: { time_zone: 'America/New_York', as_of: '2026-12-03',
    day1: { eligible: 100, retained: 41, percent: 41.0 }, day7: { eligible: 80, retained: 20, percent: 25.0 }, day30: { eligible: 0, retained: 0, percent: null },
    cohorts: [{ signup_day: '2026-11-30', size: 5, day1: 2, day7: null, day30: null }, { signup_day: '2026-12-01', size: 7, day1: null, day7: null, day30: null }] },
  challenges: { time_zone: 'America/New_York', days: 30, from: '2026-11-04', to: '2026-12-03', created: 17, completed: 9, invites_sent: 40, invites_accepted: 31, acceptance_percent: 77.5, average_participants: 2.4, rows: [] },
  notifications: { total_users: 1234, push_on: 800, push_off: 434, percent_on: 64.8 },
} as const;
