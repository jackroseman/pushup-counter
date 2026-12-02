import { DEFAULT_APP_SETTINGS, fetchAppSettings, parseAppSettings, parseFormScoreWeights, parseReportSettings, SettingsSource } from '../src/backend/appSettings';

const seed = [
  { key: 'form_score_weights', value: { depth: 0.5, consistency: 0.3, tempo: 0.2 } },
  { key: 'async_max_participants', value: 8 },
  { key: 'live_max_participants', value: 2 },
  { key: 'friends_visibility', value: 'league_and_challenge_results' },
  { key: 'upload_grace_s', value: 900 },
  {
    key: 'league_improvement_weights',
    value: { per_rep_above_usual: 1, per_goal_day: 20, perfect_week: 30, baseline_weeks: 8, baseline_min_weeks: 3 },
  },
  { key: 'solo_account_mode', value: 'anonymous_optional_sign_in' },
  { key: 'sign_in_prompt', value: { enabled: true, after_sets: 3, snooze_days: 14 } },
  { key: 'invite_links', value: { scheme: 'pushupcounter', web_base_url: null } },
  {
    key: 'async_battle_defaults',
    value: {
      deadline_hours: 24,
      deadline_options_hours: [24, 72, 168],
      max_deadline_hours: 168,
      invite_expiry_hours: 24,
      timed_durations_s: [60, 120],
      attempts_allowed: 1,
      link_max_uses: 7,
      max_reps_idle_end_s: 15,
      max_reps_cap_s: 600,
      invite_accept_days: 3,
    },
  },
  { key: 'set_idle_warn_after_s', value: 3 },
  { key: 'set_idle_countdown_s', value: 5 },
  { key: 'notifications', value: { reminder_hours_before: 2, reminder_at_half_time: true } },
];

describe('app settings', () => {
  it('defaults match the database seed', () => {
    expect(parseAppSettings(seed)).toEqual(DEFAULT_APP_SETTINGS);
    expect(parseAppSettings([])).toEqual(DEFAULT_APP_SETTINGS);
  });

  it('reads tuned values from the server', () => {
    const s = parseAppSettings([
      { key: 'async_max_participants', value: 12 },
      { key: 'invite_links', value: { scheme: 'pushupcounter', web_base_url: 'https://pushup.example.app/' } },
    ]);
    expect(s.asyncMaxParticipants).toBe(12);
    expect(s.inviteLinks.webBaseUrl).toBe('https://pushup.example.app');
    const tuned = parseAppSettings([
      { key: 'streak_lengths', value: { options_days: [7, 14], min_days: 3, max_days: 40 } },
      { key: 'team_targets', value: { options: [100, 200], min: 10, max: 1000, default: 200, default_window: 'day' } },
      { key: 'challenge_custom_max_days', value: 30 },
    ]);
    expect(tuned.streakLengths).toEqual({ optionsDays: [7, 14], minDays: 3, maxDays: 40 });
    expect(tuned.teamTargets.defaultTarget).toBe(200);
    expect(tuned.teamTargets.defaultWindow).toBe('day');
    expect(tuned.challengeCustomMaxDays).toBe(30);
  });

  it('keeps defaults for invalid values and ignores unknown keys', () => {
    const s = parseAppSettings([
      { key: 'async_max_participants', value: 1 },
      { key: 'live_max_participants', value: 2.5 },
      { key: 'friends_visibility', value: 'everything' },
      { key: 'invite_links', value: { scheme: 'Bad Scheme', web_base_url: 'http://insecure' } },
      { key: 'something_new', value: 42 },
      { key: 'solo_account_mode', value: 'anonymous_optional_sign_in' },
      { key: 'sign_in_prompt', value: { enabled: false, after_sets: 5, snooze_days: 7 } },
    ]);
    expect(s.asyncMaxParticipants).toBe(8);
    expect(s.liveMaxParticipants).toBe(2);
    expect(s.friendsVisibility).toBe('league_and_challenge_results');
    expect(s.inviteLinks).toEqual({ scheme: 'pushupcounter', webBaseUrl: null });
  });

  it('normalises form weights and rejects bad ones', () => {
    expect(parseFormScoreWeights({ depth: 1, consistency: 0.6, tempo: 0.4 })).toEqual({ depth: 0.5, consistency: 0.3, tempo: 0.2 });
    expect(parseFormScoreWeights({ depth: -1, consistency: 1, tempo: 1 })).toEqual(DEFAULT_APP_SETTINGS.formScoreWeights);
    expect(parseFormScoreWeights({ depth: 0, consistency: 0, tempo: 0 })).toEqual(DEFAULT_APP_SETTINGS.formScoreWeights);
    expect(parseFormScoreWeights('nope')).toEqual(DEFAULT_APP_SETTINGS.formScoreWeights);
  });

  it('fetch falls back to defaults without a backend, on error, or when offline', async () => {
    expect(await fetchAppSettings(null)).toEqual(DEFAULT_APP_SETTINGS);
    const failing: SettingsSource = { from: () => ({ select: async () => ({ data: null, error: new Error('x') }) }) };
    expect(await fetchAppSettings(failing)).toEqual(DEFAULT_APP_SETTINGS);
    const throwing: SettingsSource = { from: () => ({ select: () => Promise.reject(new Error('offline')) }) };
    expect(await fetchAppSettings(throwing)).toEqual(DEFAULT_APP_SETTINGS);
    const ok: SettingsSource = { from: () => ({ select: async () => ({ data: [{ key: 'async_max_participants', value: 6 }], error: null }) }) };
    expect((await fetchAppSettings(ok)).asyncMaxParticipants).toBe(6);
  });

  it('reads async battle defaults and notification settings', () => {
    const s = parseAppSettings([
      { key: 'async_battle_defaults', value: { deadline_hours: 48, deadline_options_hours: [72, 12, 12, 400], max_deadline_hours: 96, timed_durations_s: [90] } },
      { key: 'notifications', value: { reminder_hours_before: 1, reminder_at_half_time: false } },
    ]);
    expect(s.asyncBattleDefaults.deadlineHours).toBe(48);
    // a list with an out-of-range entry falls back to the default options (capped to the max)
    expect(s.asyncBattleDefaults.deadlineOptionsHours).toEqual([24, 72]);
    expect(s.asyncBattleDefaults.maxDeadlineHours).toBe(96);
    expect(s.asyncBattleDefaults.timedDurationsS).toEqual([90]);
    expect(s.asyncBattleDefaults).not.toHaveProperty('maxRepsIdleEndS');
    expect(s.notifications).toEqual({ reminderHoursBefore: 1, reminderAtHalfTime: false });

    const t = parseAppSettings([{ key: 'async_battle_defaults', value: { deadline_options_hours: [12, 6, 12], max_deadline_hours: 24, deadline_hours: 100 } }]);
    expect(t.asyncBattleDefaults.deadlineOptionsHours).toEqual([6, 12]);
    expect(t.asyncBattleDefaults.deadlineHours).toBe(24);
    expect(parseAppSettings([{ key: 'async_battle_defaults', value: 'nope' }, { key: 'notifications', value: [] }])).toEqual(DEFAULT_APP_SETTINGS);
  });

  it('parses the shared idle durations and ignores a leftover max_reps_idle_end_s key', () => {
    const ok = parseAppSettings([
      { key: 'set_idle_warn_after_s', value: 4 },
      { key: 'set_idle_countdown_s', value: 6 },
    ]);
    expect(ok.setIdleWarnAfterS).toBe(4);
    expect(ok.setIdleCountdownS).toBe(6);
    const fallback = parseAppSettings([
      { key: 'set_idle_warn_after_s', value: 0 },
      { key: 'set_idle_countdown_s', value: 61 },
      { key: 'async_battle_defaults', value: { max_reps_idle_end_s: 15, max_reps_cap_s: 600 } },
    ]);
    expect(fallback.setIdleWarnAfterS).toBe(3);
    expect(fallback.setIdleCountdownS).toBe(5);
    expect(fallback.asyncBattleDefaults).not.toHaveProperty('maxRepsIdleEndS');
    expect(fallback.asyncBattleDefaults.maxRepsCapS).toBe(600);
  });
});

describe('invite_accept_days', () => {
  it('reads 3 from the defaults and falls back outside 1–30', () => {
    expect(parseAppSettings([]).asyncBattleDefaults.inviteAcceptDays).toBe(3);
    const ok = parseAppSettings([
      { key: 'async_battle_defaults', value: { invite_accept_days: 7, deadline_hours: 24, deadline_options_hours: [24], max_deadline_hours: 168, invite_expiry_hours: 24, timed_durations_s: [60], attempts_allowed: 1, link_max_uses: 7, max_reps_cap_s: 600, claim_set_max_age_s: 1800, multi_day_window_days: 7, multi_day_window_options_days: [1, 7, 14] } },
    ]);
    expect(ok.asyncBattleDefaults.inviteAcceptDays).toBe(7);
    const bad = parseAppSettings([
      { key: 'async_battle_defaults', value: { invite_accept_days: 0 } },
    ]);
    expect(bad.asyncBattleDefaults.inviteAcceptDays).toBe(3);
  });
});

describe('report_settings', () => {
  it('bundles no support address; it comes from the server row', () => {
    expect(DEFAULT_APP_SETTINGS.report.supportEmail).toBeNull();
    expect(DEFAULT_APP_SETTINGS.report.reasons.map((r) => r.key)).toEqual(['offensive_name', 'harassment', 'spam', 'other']);
    expect(DEFAULT_APP_SETTINGS.report.reviewHours).toBe(24);
  });

  it('reads the reasons, the review promise and the support address from the server row', () => {
    const s = parseAppSettings([
      {
        key: 'report_settings',
        value: { reasons: [{ key: 'spam', label: ' Spam ' }, { key: 'Bad Key', label: 'x' }, { label: 'no key' }], per_day: 20, review_hours: 48, support_email: 'help@example.com' },
      },
    ]);
    expect(s.report).toEqual({ reasons: [{ key: 'spam', label: 'Spam' }], reviewHours: 48, supportEmail: 'help@example.com' });
  });

  it('keeps the defaults for a missing or malformed row', () => {
    expect(parseAppSettings([]).report).toEqual(DEFAULT_APP_SETTINGS.report);
    expect(parseReportSettings('nope')).toEqual(DEFAULT_APP_SETTINGS.report);
    expect(parseReportSettings({ reasons: [], review_hours: 0, support_email: 'not an email' })).toEqual(DEFAULT_APP_SETTINGS.report);
  });
});
