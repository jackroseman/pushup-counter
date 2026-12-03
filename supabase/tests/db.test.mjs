// Database tests: loads Supabase stubs + every migration into PGlite (in-process Postgres),
// then runs the scenario steps in cases.mjs in order, and checks that every
// public function and view has a behavioral test (see coverage.mjs). Run: npm run test:db
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { steps as appSteps, checks as appChecks } from './cases.mjs';
import { adminSteps, adminChecks, assertAdminGuard } from './admin.mjs';
import { assertAppRpcsTested, assertPublicApiCoverage } from './coverage.mjs';
import { assertCatalogHardening } from './catalog-assert.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(here, '..', 'migrations');
// pg_cron is not available in PGlite; scheduling migrations are skipped locally.
const migrations = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql') && !f.endsWith('_cron.sql')).sort();

// RFC 0014: the admin scenario runs after the app scenarios, in the same database.
const steps = [...appSteps, ...adminSteps];
const checks = { ...appChecks, ...adminChecks };

const db = new PGlite({ extensions: { citext } });

test('migrations apply', async () => {
  await db.exec(`alter database postgres set search_path = "$user", public, extensions`);
  await db.exec(fs.readFileSync(path.join(here, 'stubs.sql'), 'utf8'));
  for (const f of migrations) await db.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));
});

// PGlite cases use SET ROLE the way PostgREST switches roles, but they often
// skip the JWT role claim. ensure_detector_config is SECURITY DEFINER, so it
// cannot see current_user as the caller and relies on that claim (or auth.uid()).
function withJwtRole(sql) {
  return sql
    .replaceAll("set role service_role;", "select set_config('request.jwt.claim.role','service_role',false); set role service_role;")
    .replaceAll("set role authenticated;", "select set_config('request.jwt.claim.role','authenticated',false); set role authenticated;")
    .replaceAll("set role admin;", "select set_config('request.jwt.claim.role','admin',false); set role admin;")
    .replaceAll("set role anon;", "select set_config('request.jwt.claim.role','anon',false); set role anon;")
    .replaceAll("reset role;", "select set_config('request.jwt.claim.role','',false); reset role;");
}

for (const [title, sql] of steps) {
  test(title, async () => {
    const expectErr = /expect ERR/.test(title);
    let results;
    try {
      results = await db.exec(withJwtRole(sql));
    } catch (e) {
      await db.exec("select set_config('request.jwt.claim.role','',false); reset role; rollback;").catch(() => {});
      if (expectErr) return;
      throw e;
    }
    await db.exec("select set_config('request.jwt.claim.role','',false); reset role;");
    assert.ok(!expectErr, 'expected an error, but the step succeeded');
    const rows = results
      .filter((x) => x.fields.length && !(x.fields.length === 1 && x.fields[0].name === 'set_config'))
      .map((x) => x.rows);
    checks[title]?.(rows);
  });
}

test('public RPCs and views have behavioral coverage', async () => {
  await assertPublicApiCoverage(db, { steps, checks, assert });
});

test('every RPC the app uses has a behavioral test', async () => {
  await assertAppRpcsTested(db, { steps, checks, assert, srcDir: path.join(here, '..', '..', 'src'), fs, path });
});

test('admin schema is locked down, every function is gated and tested, and every non-admin caller is refused', async () => {
  await assertAdminGuard(db, { steps, checks, assert });
});

test('catalog hardening: search_path, foreign-key indexes, and private execute grants', async () => {
  await assertCatalogHardening(db, assert);
});

// RFC 0002 phase 2 re-scores history (decided): a fresh database gets every migration before the
// proximity removal, a 1.3.0 set with chest-touched reps (the #99 shape), then the rest.
test('rfc0002 phase 2 migration re-scores reps that counted only through proximity', async () => {
  const PHASE2 = '20261129180000_rfc0002_remove_proximity.sql';
  const old = new PGlite({ extensions: { citext } });
  await old.exec(`alter database postgres set search_path = "$user", public, extensions`);
  await old.exec(fs.readFileSync(path.join(here, 'stubs.sql'), 'utf8'));
  const before = migrations.filter((f) => f < PHASE2);
  for (const f of before) await old.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));

  const user = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const start = Date.now() - 60000;
  const cfg = { algorithmVersion: 2, floorDistance: 0.08, fullRatio: 0.7, goodRatio: 0.45, minCountRatio: 0.3, topZoneRatio: 0.2, minRepIntervalMs: 400, minNearDurationMs: 80, smoothingWindow: 3, proximityImpliesFull: true };
  // Top 0.42 m. 1: touched, tracked only to 0.40 m. 2: touched, no bottom. 3: touched, tracked to
  // 0.19 m (Good on depth). 4: not touched, tracked to 0.15 m (Full).
  const reps = [[0.4, true], [null, true], [0.19, true], [0.15, false]].map(([bottom, touched], i) => ({
    index: i + 1, startedAt: start + 1000 + i * 1500, bottomAt: bottom === null ? null : start + 1600 + i * 1500,
    timestamp: start + 2200 + i * 1500, bottomDistance: bottom, topDistance: 0.44, faceLostAtBottom: false,
    proximityTouched: touched, source: 'depth', quality: 'full',
  }));
  const set = { id: 'old-99', startedAt: start, endedAt: start + 9000, version: 2, calibratedTopDistance: 0.42, depthTracking: true, detectorConfig: cfg, reps };
  await old.exec(`insert into auth.users values ('${user}'); insert into public.profiles (id, username) values ('${user}', 'tester');`);
  const read = async () =>
    (await old.query(`select rm.quality, rm.implausible_reason as reason, sm.good_or_better_reps::int as counted
       from rep_metrics rm join set_metrics sm on sm.set_id = rm.set_id order by rm.rep_index`)).rows;
  await old.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${user}',false); select submit_set('${JSON.stringify(set)}'::jsonb); reset role;`);
  assert.deepEqual(await read(), [
    { quality: 'full', reason: null, counted: 4 },
    { quality: 'full', reason: null, counted: 4 },
    { quality: 'full', reason: null, counted: 4 },
    { quality: 'full', reason: null, counted: 4 },
  ]);

  for (const f of migrations.filter((f) => f >= PHASE2)) await old.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));
  assert.deepEqual(await read(), [
    { quality: 'shallow', reason: 'below_count_threshold', counted: 2 },
    { quality: null, reason: null, counted: 2 },
    { quality: 'good', reason: null, counted: 2 },
    { quality: 'full', reason: null, counted: 2 },
  ]);
  await old.close();
});

// RFC 0008 must not rewrite invite_expires_at on challenges that already exist
// (two pending prod rows keep their current end-of-window expiry).
test('rfc0008 migration does not rewrite existing invite_expires_at', async () => {
  const M = '20261201033000_rfc0008_pending_challenge_acceptance.sql';
  const old = new PGlite({ extensions: { citext } });
  await old.exec(`alter database postgres set search_path = "$user", public, extensions`);
  await old.exec(fs.readFileSync(path.join(here, 'stubs.sql'), 'utf8'));
  for (const f of migrations.filter((f) => f < M)) {
    await old.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));
  }

  const sql = fs.readFileSync(path.join(migrationsDir, M), 'utf8');
  const setLists = [...sql.matchAll(/update\s+public\.challenges\s+set\s+([\s\S]*?)(?:\s+where|\s*;)/gi)].map((m) => m[1]);
  assert.equal(setLists.some((s) => /invite_expires_at\s*=/.test(s)), false, 'migration updates challenges.invite_expires_at: ' + setLists.join(' || '));

  const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  await old.exec(`
    insert into auth.users values ('${A}'), ('${B}');
    select set_config('request.jwt.claim.role','authenticated',false);
    set role authenticated;
    select set_config('request.jwt.claim.sub','${A}',false);
    insert into profiles(id, username, display_name) values ('${A}', 'sunny', 'Sunny');
    select set_config('request.jwt.claim.sub','${B}',false);
    insert into profiles(id, username, display_name) values ('${B}', 'bob', 'Bob');
    select set_config('request.jwt.claim.sub','${A}',false);
    select send_friend_request('bob');
    select set_config('request.jwt.claim.sub','${B}',false);
    select send_friend_request('sunny');
    select set_config('request.jwt.claim.sub','${A}',false);
    select create_challenge('{"kind":"total","durationDays":30,"friendIds":["${B}"]}'::jsonb) as created;
    select set_config('request.jwt.claim.role','',false);
    reset role;
  `);
  const before = (await old.query(`select id, invite_expires_at, ends_at from challenges`)).rows;
  assert.equal(before.length, 1);
  assert.ok(before[0].invite_expires_at, 'pre-migration invite_expires_at missing');

  await old.exec(sql);

  const after = (await old.query(`select id, invite_expires_at, ends_at from challenges where id = $1`, [before[0].id])).rows;
  assert.equal(after.length, 1);
  const ts = (v) => new Date(v).toISOString();
  assert.equal(ts(after[0].invite_expires_at), ts(before[0].invite_expires_at),
    `invite_expires_at rewritten from ${ts(before[0].invite_expires_at)} to ${ts(after[0].invite_expires_at)}`);
  assert.equal(ts(after[0].ends_at), ts(before[0].ends_at));
  await old.close();
});

const ALLOWED_PROFILE_NAMES = [
  null,
  '',
  '   ',
  'Jack',
  'Sunny',
  'Dana',
  'Bob',
  'Carol',
  'Madison',
  'Helen',
  'Christopher',
  'Cassidy',
  'Class',
  'Bass',
  'Pass',
  'Assistant',
  'Classic',
  'Scunthorpe',
  'Penistone',
  'Therapist',
  'Therapists',
  'Dickinson',
  'Dickson',
  'Hitchcock',
  'Cockburn',
  'Essex',
  'Sussex',
  'Peacock',
  'Hancock',
  'Cocktail',
  'Stafford',
  'Helping',
  'Supportive',
  'Officially',
  'Shiitake',
  'Analog',
  'Canal',
  'Pistol',
  'Lightwater',
  'pushup_bot',
  'pushup_king',
  'athlete_100',
  'jack_roseman',
  'nfilter',
  'I support Jack',
  'Sunny D',
];

const BLOCKED_PROFILE_NAMES = [
  'fuck',
  'FUCK',
  'fUcK',
  'f u c k',
  'f.u.c.k',
  'f_u_c_k',
  'fück',
  'sh1t',
  '$h1t',
  'fuckyou',
  'asshole',
  'admin',
  'Admin',
  'ADMIN',
  'adm1n',
  'a d m i n',
  '@dmin',
  'admin1',
  'admin123',
  'The Admin',
  'support',
  'Support',
  'support99',
  'Rep Royale',
  'reproyale',
  'RepRoyale',
  'r3p_royale',
  'rep-royale',
  'official',
  'moderator',
  'The Official',
  '\u0430dmin',
  '8itch',
];

test('profile names: real names and scunthorpe cases are allowed; slurs, reserved names, and evasions are blocked', async () => {
  const falsePositives = [];
  for (const n of ALLOWED_PROFILE_NAMES) {
    const r = await db.query('select private.profile_name_allowed($1) as ok', [n]);
    if (r.rows[0].ok !== true) falsePositives.push(n);
  }
  const missed = [];
  for (const n of BLOCKED_PROFILE_NAMES) {
    const r = await db.query('select private.profile_name_allowed($1) as ok', [n]);
    if (r.rows[0].ok !== false) missed.push(n);
  }
  assert.deepEqual(falsePositives, [], `false positives: ${JSON.stringify(falsePositives)}`);
  assert.deepEqual(missed, [], `missed blocks: ${JSON.stringify(missed)}`);
});

test('profile names: authenticated cannot execute the checker', async () => {
  await assert.rejects(
    () => db.exec(`select set_config('request.jwt.claim.role','authenticated',false); set role authenticated; select private.profile_name_allowed('jack');`),
    /permission denied|must be owner|42883|42501/i,
  );
  await db.exec(`select set_config('request.jwt.claim.role','',false); reset role;`);
});

test('profile name filter leaves existing names in place and still allows other column updates', async () => {
  const M = '20261202010000_profile_name_filter.sql';
  const old = new PGlite({ extensions: { citext } });
  await old.exec(`alter database postgres set search_path = "$user", public, extensions`);
  await old.exec(fs.readFileSync(path.join(here, 'stubs.sql'), 'utf8'));
  for (const f of migrations.filter((f) => f < M)) {
    await old.exec(fs.readFileSync(path.join(migrationsDir, f), 'utf8'));
  }

  const U = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa50f';
  await old.exec(`
    insert into auth.users values ('${U}');
    select set_config('request.jwt.claim.role','authenticated',false);
    set role authenticated;
    select set_config('request.jwt.claim.sub','${U}',false);
    insert into profiles(id, username, display_name, time_zone) values ('${U}', 'legacyx', 'fuck', 'UTC');
    select set_config('request.jwt.claim.role','',false);
    reset role;
  `);
  const before = (await old.query(`select username, display_name, time_zone from profiles where id = $1`, [U])).rows[0];
  assert.equal(before.username, 'legacyx');
  assert.equal(before.display_name, 'fuck');

  await old.exec(fs.readFileSync(path.join(migrationsDir, M), 'utf8'));

  const after = (await old.query(`select username, display_name, time_zone from profiles where id = $1`, [U])).rows[0];
  assert.deepEqual(after, before, 'migration rewrote an existing profile name');

  await old.exec(`
    select set_config('request.jwt.claim.role','authenticated',false);
    set role authenticated;
    select set_config('request.jwt.claim.sub','${U}',false);
    update profiles set time_zone = 'America/New_York' where id = '${U}';
    select set_config('request.jwt.claim.role','',false);
    reset role;
  `);
  const zoned = (await old.query(`select display_name, time_zone from profiles where id = $1`, [U])).rows[0];
  assert.equal(zoned.display_name, 'fuck');
  assert.equal(zoned.time_zone, 'America/New_York');

  let blocked = false;
  try {
    await old.exec(`
      select set_config('request.jwt.claim.role','authenticated',false);
      set role authenticated;
      select set_config('request.jwt.claim.sub','${U}',false);
      update profiles set display_name = 'admin' where id = '${U}';
    `);
  } catch (e) {
    blocked = /23514|check_violation|not allowed/i.test(String(e));
    if (!blocked) throw e;
  }
  await old.exec(`select set_config('request.jwt.claim.role','',false); reset role;`).catch(() => {});
  assert.equal(blocked, true, 'grandfathered row was allowed to set a new blocked display name');
  await old.close();
});
