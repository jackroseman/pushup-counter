// No database: checks the guards and the SQL the staging sync builds
// (supabase/staging/sync-from-prod.mjs). The load itself is exercised by a dry run and a
// real run of the "Sync staging from production" workflow.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertSafeTargets,
  assertLoadResult,
  buildLoadSql,
  buildReadSql,
  buildVerifySql,
  describeApiError,
  expectedTargetCount,
  BOT_COUNT_KEYS,
  TABLES,
} from '../staging/sync-from-prod.mjs';

const prod = 'qjvmkqajlvpzfyynbetn';
const staging = 'qkfdkeoijboazztnliob';

function sourceData(overrides = {}) {
  return Object.fromEntries(
    TABLES.map(({ key }) => {
      if (key === 'detector_configs') return [key, overrides[key] ?? [{ id: 1 }]];
      const n = overrides[key]?.length ?? overrides[key] ?? 0;
      if (Array.isArray(overrides[key])) return [key, overrides[key]];
      return [key, Array.from({ length: n }, () => ({}))];
    }),
  );
}

function gotCounts(data, { botPresent = true, keptDetectorConfigs = 0, extras = {} } = {}) {
  const got = {
    keep_user_present: 'true',
    bot_present: botPresent ? 'true' : 'false',
    push_tokens: '0',
    outbox: '0',
    sessions: '0',
    copied_detector_configs: String(data.detector_configs.length),
    kept_detector_configs: String(keptDetectorConfigs),
    ...extras,
  };
  for (const { key } of TABLES) {
    if (got[key] != null) continue;
    got[key] = String(
      expectedTargetCount(key, data[key].length, { botPresent, keptDetectorConfigs }),
    );
  }
  return got;
}

test('refuses a target that is the source, not staging, or malformed', () => {
  const ok = { sourceRef: prod, targetRef: staging, sourceName: 'pushup-battles-prod', targetName: 'pushup-battles-staging' };
  assert.doesNotThrow(() => assertSafeTargets(ok));
  assert.throws(() => assertSafeTargets({ ...ok, targetRef: prod, targetName: 'pushup-battles-staging' }), /same project/);
  assert.throws(() => assertSafeTargets({ ...ok, targetName: 'pushup-battles-prod' }), /not named staging/);
  assert.throws(() => assertSafeTargets({ ...ok, sourceName: 'pushup-battles-staging' }), /must be production/);
  assert.throws(() => assertSafeTargets({ ...ok, targetRef: 'nope' }), /20-letter/);
  assert.throws(() => assertSafeTargets({ ...ok, sourceRef: undefined }), /20-letter/);
});

test('never copies push tokens, the outbox, server config, app settings or sessions', () => {
  const copied = TABLES.map((t) => t.table);
  for (const banned of ['push_tokens', 'notification_outbox', 'server_config', 'app_settings', 'sessions', 'refresh_tokens']) {
    assert.ok(!copied.some((t) => t.includes(banned)), `${banned} must not be copied`);
  }
  const load = buildLoadSql(Object.fromEntries(TABLES.map((t) => [t.key, []])));
  assert.match(load, /truncate [^;]*public\.push_tokens[^;]*private\.notification_outbox/);
  assert.match(load, /delete from auth\.sessions/);
  assert.match(load, /delete from auth\.refresh_tokens/);
  assert.doesNotMatch(load, /truncate [^;]*app_settings/);
  assert.doesNotMatch(load, /truncate [^;]*server_config/);
});

test('the read query only reads, and covers every table', () => {
  const read = buildReadSql();
  assert.doesNotMatch(read, /\b(insert|update|delete|truncate|drop|alter)\b/i);
  for (const t of TABLES) assert.ok(read.includes(`'${t.key}'`));
});

test('the load is one transaction with triggers off for the insert and a scrub', () => {
  const load = buildLoadSql(Object.fromEntries(TABLES.map((t) => [t.key, []])));
  assert.match(load, /^begin;/);
  assert.match(load, /commit;$/);
  assert.match(load, /set local session_replication_role = replica/);
  assert.match(load, /provider_id = 'staging-'/);
  assert.match(load, /raw_user_meta_data = '\{\}'/);
  assert.match(load, /setval\('public\.detector_configs_id_seq'/);
});

test('the load keeps staging-only detector_configs at their original ids', () => {
  const load = buildLoadSql(Object.fromEntries(TABLES.map((t) => [t.key, []])));
  assert.match(load, /create temp table _staging_configs/);
  assert.match(load, /insert into public\.detector_configs overriding system value/);
  assert.match(load, /not exists \(select 1 from public\.detector_configs d where d\.id = s\.id\)/);
  assert.doesNotMatch(load, /algorithm_version\s*=\s*4/);
});

test('refuses data that would break out of the SQL quoting', () => {
  assert.throws(() => buildLoadSql({ x: '$sync$' }), /quote tag/);
});

test('the verify query counts every table and checks the kept user, bot, and emptied tables', () => {
  const verify = buildVerifySql({ detector_configs: [{ id: 1 }] });
  for (const t of TABLES) assert.ok(verify.includes(`from ${t.table}`));
  assert.match(verify, /keep_user_present/);
  assert.match(verify, /bot_present/);
  assert.match(verify, /pushup_bot/);
  assert.match(verify, /auth\.sessions/);
  assert.match(verify, /kept_detector_configs/);
  assert.match(verify, /copied_detector_configs/);
  assert.match(verify, /array\[1\]::bigint\[\]/);
});

test('the verify query only interpolates integer detector_config ids', () => {
  const verify = buildVerifySql({
    detector_configs: [{ id: 1 }, { id: '7; drop table public.detector_configs' }, { id: 7 }],
  });
  assert.match(verify, /array\[1,7\]::bigint\[\]/);
  assert.doesNotMatch(verify, /drop table/i);
});

test('expected counts add one for the bot and any kept detector_configs', () => {
  assert.equal(expectedTargetCount('users', 13, { botPresent: true }), 14);
  assert.equal(expectedTargetCount('profiles', 13, { botPresent: true }), 14);
  assert.equal(expectedTargetCount('notification_prefs', 13, { botPresent: true }), 14);
  assert.equal(expectedTargetCount('users', 13, { botPresent: false }), 13);
  assert.equal(expectedTargetCount('sets', 136, { botPresent: true }), 136);
  assert.equal(expectedTargetCount('detector_configs', 1, { keptDetectorConfigs: 1 }), 2);
  assert.deepEqual(BOT_COUNT_KEYS, ['users', 'profiles', 'notification_prefs']);
});

test('a good sync with the test bot and a kept detector_config passes', () => {
  const data = sourceData({
    users: 13,
    identities: 13,
    profiles: 13,
    devices: 13,
    notification_prefs: 13,
    friendships: 37,
    friend_invite_links: 7,
    challenges: 15,
    challenge_invite_links: 5,
    challenge_participants: 33,
    sets: 136,
    reps: 2334,
    set_traces: 136,
    challenge_results: 15,
    goal_enrollments: 13,
    deleted_sets: 5,
    programs: 3,
    program_segments: 12,
    friend_invite_redemptions: 2,
    detector_configs: [{ id: 1 }],
  });
  assert.doesNotThrow(() => assertLoadResult(gotCounts(data, { keptDetectorConfigs: 1 }), data));
});

test('fails when the test bot is missing, even if counts match production', () => {
  const data = sourceData({ users: 13, profiles: 13, notification_prefs: 13, detector_configs: [{ id: 1 }] });
  const got = gotCounts(data, { botPresent: false });
  assert.throws(() => assertLoadResult(got, data), /test bot is missing/);
});

test('fails when a real table mismatches, even if the bot is present', () => {
  const data = sourceData({ users: 13, profiles: 13, notification_prefs: 13, sets: 136, detector_configs: [{ id: 1 }] });
  const got = gotCounts(data, { extras: { sets: '135' } });
  assert.throws(() => assertLoadResult(got, data), /public\.sets/);
});

test('fails when bot tables are not exactly production plus one', () => {
  const data = sourceData({ users: 13, profiles: 13, notification_prefs: 13, detector_configs: [{ id: 1 }] });
  const got = gotCounts(data, { extras: { users: '15', profiles: '14', notification_prefs: '14' } });
  assert.throws(() => assertLoadResult(got, data), /auth\.users/);
});

test('fails when push_tokens, sessions, or the outbox are not empty', () => {
  const data = sourceData({ users: 13, profiles: 13, notification_prefs: 13, detector_configs: [{ id: 1 }] });
  assert.throws(
    () => assertLoadResult(gotCounts(data, { extras: { push_tokens: '9' } }), data),
    /not empty/,
  );
  assert.throws(
    () => assertLoadResult(gotCounts(data, { extras: { sessions: '1' } }), data),
    /not empty/,
  );
  assert.throws(
    () => assertLoadResult(gotCounts(data, { extras: { outbox: '2' } }), data),
    /not empty/,
  );
});

test('fails when a production detector_config is missing after the load', () => {
  const data = sourceData({ users: 13, profiles: 13, notification_prefs: 13, detector_configs: [{ id: 1 }] });
  const got = gotCounts(data, { keptDetectorConfigs: 1, extras: { copied_detector_configs: '0', detector_configs: '1' } });
  assert.throws(() => assertLoadResult(got, data), /public\.detector_configs/);
});

test('empties private.user_reports together with the tables it references', () => {
  const load = buildLoadSql(Object.fromEntries(TABLES.map((t) => [t.key, []])));
  assert.match(load, /truncate [^;]*private\.user_reports/);
  assert.ok(!TABLES.some((t) => t.table.includes('user_reports')), 'reports are never copied');
});

test('API errors name the step and the Postgres code, and never quote values', () => {
  const body = JSON.stringify({
    message: 'Failed to run sql query: ERROR:  23505: duplicate key value violates unique constraint "x_key"\nDETAIL:  Key (username)=(alice) already exists.\n',
  });
  const out = describeApiError('Load', 400, body);
  assert.match(out, /Load failed: HTTP 400, Postgres 23505: duplicate key value violates unique constraint <value>/);
  assert.doesNotMatch(out, /alice|x_key|DETAIL/);
  assert.equal(describeApiError('Load', 500, 'not json'), 'Load failed: HTTP 500');
});
