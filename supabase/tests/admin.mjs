/**
 * RFC 0014: tests and the CI guard for the `admin` schema.
 *
 * The scenario steps (adminSteps / adminChecks) run inside db.test.mjs after the app scenarios, in the same
 * database. The guard (assertAdminGuard) then walks the live catalog:
 *   - every function in schema admin starts with the private.is_admin() check, is SECURITY DEFINER, pins
 *     search_path, and has a behavioral test that runs it as an admin;
 *   - anon, authenticated and PUBLIC hold no privilege on the schema, its functions, tables, views or sequences;
 *   - every caller that is not a listed admin is refused by every function, with a permission error (not
 *     empty data), whatever the function's arguments.
 * A new function in schema admin is covered by the guard the moment it exists. Nothing to register.
 */

const ADM = 'a0a0a0a0-0000-4000-8000-00000000000a'; // on the list, removed again at the end of the scenario
const KEEP = 'a0a0a0a0-0000-4000-8000-00000000000b'; // on the list for the whole run
const U1 = 'a0a0a0a0-0000-4000-8000-000000000001'; // regular user, logs sets today
const U2 = 'a0a0a0a0-0000-4000-8000-000000000002'; // regular user, one set 3 days ago
const U3 = 'a0a0a0a0-0000-4000-8000-000000000003'; // regular user, sets 20 and 45 days ago
const U4 = 'a0a0a0a0-0000-4000-8000-000000000004'; // regular user, signed up but never logged a set

const NY = 'America/New_York';
// A moment on a New York calendar day: `daysAgo` days back from today there, at the given wall-clock time.
const at = (daysAgo, time) =>
  `((((now() at time zone '${NY}')::date - ${daysAgo})::timestamp + time '${time}') at time zone '${NY}')`;

const asAdmin = (u) => `set role admin; select set_config('request.jwt.claim.sub','${u}',false);`;
const asUser = (u) => `set role authenticated; select set_config('request.jwt.claim.sub','${u}',false);`;

// A set the app would count: legacy sets carry a quality per rep, so no detector config is needed.
const logSet = (user, id, started, reps) =>
  `with s as (
     insert into public.sets (user_id, client_set_id, data_version, started_at, ended_at, recorded_time_zone)
     values ('${user}', '${id}', 1, ${started}, ${started} + interval '1 minute', '${NY}') returning id)
   insert into public.reps (set_id, rep_index, completed_ms, legacy_quality)
   select s.id, i, i * 1000, 'good' from s, generate_series(1, ${reps}) i;`;


// More people for the metric functions. Every group below is seeded after a baseline read, and checked as the
// change from that baseline, because the app scenarios that ran earlier left their own rows behind.
const D1 = 'a0a0a0a0-0000-4000-8000-0000000000d1';
const D2 = 'a0a0a0a0-0000-4000-8000-0000000000d2';
const DS = 'a0a0a0a0-0000-4000-8000-0000000000d3'; // daylight saving
const R = [1, 2, 3, 4, 5, 6].map((i) => `a0a0a0a0-0000-4000-8000-0000000000e${i}`); // retention
const CR = 'a0a0a0a0-0000-4000-8000-0000000000c0'; // challenge creator
const P = [1, 2, 3, 4, 5].map((i) => `a0a0a0a0-0000-4000-8000-0000000000c${i}`); // challenge participants
const N = [1, 2, 3, 4, 5].map((i) => `a0a0a0a0-0000-4000-8000-0000000000f${i}`); // notifications
const SY = 'a0a0a0a0-0000-4000-8000-0000000000b1'; // sync health
const uuids = (list) => list.map((u) => `('${u}')`).join(', ');
const profiles = (list, prefix) => list.map((u, i) => `('${u}', '${prefix}${i + 1}')`).join(', ');

// A New York wall-clock time on an absolute date, for the daylight saving checks.
const nyStamp = (local) => `(timestamp '${local}' at time zone '${NY}')`;

// A set that arrived at `received`, for the sync health numbers.
const syncSet = (id, received, { attempts = 'null', queued = 'null', wait = 600 } = {}) =>
  `insert into public.sets (user_id, client_set_id, data_version, app_version, started_at, ended_at, received_at, queued_at, upload_attempts, recorded_time_zone)
   values ('${SY}', '${id}', 1, 'adm-1', ${received} - interval '${wait + 60} seconds', ${received} - interval '${wait} seconds', ${received}, ${queued}, ${attempts}, '${NY}');`;
const reject = (id, reason, created, dismissed = 'null') =>
  `insert into public.set_rejections (user_id, client_set_id, reason_code, message, app_version, created_at, dismissed_at)
   values ('${SY}', '${id}', '${reason}', 'x', 'adm-1', ${created}, ${dismissed});`;

// Challenges and who was invited. The creator joins by a trigger; invite times are set to the moments under test.
const makeChallenge = (id, created, status, finished) =>
  `insert into public.challenges (id, created_by, mode, kind, max_participants, invite_expires_at, ends_at, created_at, status, finished_at)
   values ('${id}', '${CR}', 'async', 'best_set', 6, ${created} + interval '1 day', ${created} + interval '3 days', ${created}, '${status}', ${finished});`;
const invite = (challenge, user, status, invited) =>
  `insert into public.challenge_participants (challenge_id, user_id, status, invited_by, invited_at, responded_at)
   values ('${challenge}', '${user}', '${status}', '${CR}', ${invited}, ${status === 'invited' ? 'null' : invited});`;
const CH_A = 'a0a0a0a0-0000-4000-8000-00000000ca01';
const CH_B = 'a0a0a0a0-0000-4000-8000-00000000ca02';
const CH_C = 'a0a0a0a0-0000-4000-8000-00000000ca03';

let before = null;
let dailyBefore, retentionBefore, challengesBefore, notificationsBefore, syncBefore; // overview numbers before the scenario's sets exist; checks compare against it

export const adminSteps = [
  ['admin: setup the allowlist', `
    insert into auth.users values ('${ADM}'), ('${KEEP}'), ('${U1}'), ('${U2}'), ('${U3}'), ('${U4}');
    insert into private.admins (user_id) values ('${ADM}'), ('${KEEP}');`],
  ['admin: overview before the scenario sets', `${asAdmin(ADM)} select admin.overview() as o, admin.overview(7) as week, admin.overview(1) as one, admin.overview(365) as year; reset role;`],
  ['admin: sign up users and log sets around New York midnight and on older days', `
    insert into public.profiles (id, username, created_at) values
      ('${ADM}',  'adm_one',   now()),
      ('${KEEP}', 'adm_two',   now()),
      ('${U1}',   'adm_user1', now()),
      ('${U2}',   'adm_user2', ${at(3, '12:00')}),
      ('${U3}',   'adm_user3', ${at(10, '12:00')}),
      ('${U4}',   'adm_user4', ${at(40, '12:00')});
    ${logSet(U1, 'adm-u1-late-yesterday', at(1, '23:59'), 5)}
    ${logSet(U1, 'adm-u1-just-after-midnight', at(0, '00:01'), 3)}
    ${logSet(U1, 'adm-u1-same-day-again', at(0, '00:02'), 4)}
    ${logSet(U2, 'adm-u2-three-days-ago', at(3, '12:00'), 6)}
    ${logSet(U3, 'adm-u3-twenty-days-ago', at(20, '12:00'), 7)}
    ${logSet(U3, 'adm-u3-forty-five-days-ago', at(45, '12:00'), 8)}`],
  ['admin: overview after the scenario sets', `${asAdmin(ADM)} select admin.overview() as o; reset role;`],
  ['admin: the range follows p_days and is clamped to 1..365', `${asAdmin(ADM)}
    select admin.overview(7) as week, admin.overview(1) as one, admin.overview(0) as zero, admin.overview(-5) as negative,
           admin.overview(100000) as huge, admin.overview(null) as dflt, admin.overview(365) as year; reset role;`],
  ['admin: a regular app user is refused by overview (expect ERR)', `${asUser(U1)} select admin.overview(); reset role;`],
  ['admin: a regular app user cannot read the list (expect ERR)', `${asUser(U1)} select * from private.admins; reset role;`],
  ['admin: the list is closed to admins reading it directly (expect ERR)', `${asAdmin(ADM)} select * from private.admins; reset role;`],
  ['admin: the gate function is closed to a signed-in user (expect ERR)', `${asUser(U1)} select private.is_admin(); reset role;`],
  ['admin: the gate function is closed to the admin role (expect ERR)', `${asAdmin(ADM)} select private.is_admin(); reset role;`],
  ['admin: an admin keeps app permissions (rows through row-level security and app RPCs)', `${asAdmin(ADM)}
    select (select count(*) from public.profiles) as profiles_seen, public.username_available('adm_free_name') as free,
           public.username_available('adm_user1') as taken; reset role;`],
  ['admin: the token hook gives role admin only to someone on the list', `
    select private.custom_access_token_hook(jsonb_build_object('user_id', '${ADM}', 'claims', jsonb_build_object('role', 'authenticated', 'sub', '${ADM}'))) as listed,
           private.custom_access_token_hook(jsonb_build_object('user_id', '${U1}',  'claims', jsonb_build_object('role', 'authenticated', 'sub', '${U1}')))  as regular,
           private.custom_access_token_hook(jsonb_build_object('user_id', null,     'claims', jsonb_build_object('role', 'authenticated')))                       as nobody,
           private.custom_access_token_hook(jsonb_build_object('user_id', '${ADM}')) as no_claims;`],
  ['admin: Auth can run the token hook', `set role supabase_auth_admin;
    select private.custom_access_token_hook(jsonb_build_object('user_id', '${KEEP}', 'claims', jsonb_build_object('role', 'authenticated'))) as hook; reset role;`],
  ['admin: a signed-in user cannot run the token hook (expect ERR)', `${asUser(U1)}
    select private.custom_access_token_hook(jsonb_build_object('user_id', '${U1}', 'claims', jsonb_build_object('role', 'authenticated'))); reset role;`],
  ['admin: anon cannot run the token hook (expect ERR)', `set role anon;
    select private.custom_access_token_hook(jsonb_build_object('user_id', '${U1}', 'claims', jsonb_build_object('role', 'authenticated'))); reset role;`],
  // ---- admin.daily: activity per New York day ----
  ['admin: daily before', `${asAdmin(ADM)} select admin.daily(14) as r; reset role;`],
  ['admin: daily seed sets at the edges of New York days', `
    insert into auth.users values ${uuids([D1, D2])};
    insert into public.profiles (id, username, created_at) values ('${D1}', 'adm_d1', ${at(2, '12:00')}), ('${D2}', 'adm_d2', now());
    ${logSet(D1, 'adm-d1-after-midnight', at(2, '00:01'), 2)}
    ${logSet(D1, 'adm-d1-before-midnight', at(2, '23:59'), 3)}
    ${logSet(D1, 'adm-d1-at-midnight', at(1, '00:00'), 4)}
    ${logSet(D2, 'adm-d2-midday', at(2, '12:00'), 5)}
    ${logSet(D2, 'adm-d2-at-midnight-today', at(0, '00:00'), 1)}`],
  ['admin: daily after', `${asAdmin(ADM)} select admin.daily(14) as r, admin.daily(0) as one, admin.daily(-3) as neg, admin.daily(null) as dflt, admin.daily(99999) as huge; reset role;`],
  ['admin: a set lands on its New York day across both daylight saving changes', `
    insert into auth.users values ('${DS}');
    insert into public.profiles (id, username) values ('${DS}', 'adm_dst');
    ${[
      ['dst-edt-late', '2026-10-31 23:30'], ['dst-fall-back-day-start', '2026-11-01 00:30'], ['dst-fall-back-day-end', '2026-11-01 23:30'],
      ['dst-est-next', '2026-11-02 00:30'], ['dst-spring-eve', '2027-03-13 23:30'], ['dst-spring-day-start', '2027-03-14 00:30'],
      ['dst-spring-day-end', '2027-03-14 23:30'], ['dst-spring-next', '2027-03-15 00:30'],
    ].map(([id, local]) => logSet(DS, id, nyStamp(local), 1)).join('\n')}
    select day::text as day, count(*)::int as sets from private.admin_set_days() where user_id = '${DS}' group by day order by day;`],

  // ---- admin.retention ----
  ['admin: retention before', `${asAdmin(ADM)} select admin.retention() as r; reset role;`],
  ['admin: retention seed cohorts', `
    insert into auth.users values ${uuids(R)};
    insert into public.profiles (id, username, created_at) values
      ('${R[0]}', 'adm_r1', ${at(40, '12:00')}), ('${R[1]}', 'adm_r2', ${at(40, '12:00')}), ('${R[2]}', 'adm_r3', ${at(40, '12:00')}),
      ('${R[3]}', 'adm_r4', ${at(7, '12:00')}), ('${R[4]}', 'adm_r5', ${at(7, '12:00')}),
      ('${R[5]}', 'adm_r6', ${at(1, '12:00')});
    -- R1 comes back on day 1, day 7 and day 30. R2 comes back on day 1 twice, then on day 2.
    -- R3 logs on day 6, day 8 and day 30, so the 7 day mark is missed by a day either side.
    ${logSet(R[0], 'adm-r1-d1', at(39, '09:00'), 1)} ${logSet(R[0], 'adm-r1-d7', at(33, '09:00'), 1)} ${logSet(R[0], 'adm-r1-d30', at(10, '09:00'), 1)}
    ${logSet(R[1], 'adm-r2-d1a', at(39, '00:01'), 1)} ${logSet(R[1], 'adm-r2-d1b', at(39, '23:59'), 1)} ${logSet(R[1], 'adm-r2-d2', at(38, '09:00'), 1)}
    ${logSet(R[2], 'adm-r3-d0', at(40, '09:00'), 1)} ${logSet(R[2], 'adm-r3-d6', at(34, '09:00'), 1)} ${logSet(R[2], 'adm-r3-d8', at(32, '09:00'), 1)} ${logSet(R[2], 'adm-r3-d30', at(10, '23:59'), 1)}
    -- R4 comes back the day after. R5 logs late on signup day and then on day 2: the late set is not day 1.
    -- R6 signed up yesterday and logs today, but day 1 is not over yet.
    ${logSet(R[3], 'adm-r4-d1', at(6, '00:01'), 1)}
    ${logSet(R[4], 'adm-r5-d0-late', at(7, '23:59'), 1)} ${logSet(R[4], 'adm-r5-d2', at(5, '00:01'), 1)}
    ${logSet(R[5], 'adm-r6-today', at(0, '00:01'), 1)}`],
  ['admin: retention after', `${asAdmin(ADM)} select admin.retention() as r,
      ${[40, 7, 1].map((d) => `((now() at time zone '${NY}')::date - ${d})::text as d${d}`).join(', ')}; reset role;`],

  // ---- admin.challenges ----
  ['admin: challenges before', `${asAdmin(ADM)} select admin.challenges(30) as r; reset role;`],
  ['admin: challenges seed', `
    insert into auth.users values ('${CR}'), ${uuids(P)};
    insert into public.profiles (id, username) values ('${CR}', 'adm_cr'), ${P.map((u, i) => `('${u}', 'adm_p${i + 1}')`).join(', ')};
    ${makeChallenge(CH_A, at(2, '23:59'), 'completed', at(1, '00:01'))}
    ${makeChallenge(CH_B, at(0, '00:01'), 'pending', 'null')}
    ${makeChallenge(CH_C, at(45, '12:00'), 'cancelled', at(44, '12:00'))}
    ${invite(CH_A, P[0], 'accepted', at(2, '23:59'))} ${invite(CH_A, P[1], 'declined', at(2, '23:59'))} ${invite(CH_A, P[2], 'invited', at(2, '23:59'))}
    ${invite(CH_B, P[3], 'accepted', at(0, '00:01'))} ${invite(CH_B, P[4], 'forfeited', at(0, '00:01'))}
    ${invite(CH_C, P[0], 'accepted', at(45, '12:00'))} ${invite(CH_C, P[1], 'accepted', at(45, '12:00'))}`],
  ['admin: challenges after', `${asAdmin(ADM)} select admin.challenges(30) as r, admin.challenges(365) as year, admin.challenges(0) as one, admin.challenges(null) as dflt; reset role;
    select round(avg(x.people), 1)::float8 as oracle_avg from (
      select (select count(*) from public.challenge_participants p where p.challenge_id = c.id and p.status in ('accepted', 'forfeited')) as people
        from public.challenges c where c.created_at >= ${at(29, '00:00')}) x;`],

  // ---- admin.notifications ----
  ['admin: notifications before', `${asAdmin(ADM)} select admin.notifications() as r; reset role;`],
  ['admin: notifications seed', `
    insert into auth.users values ${uuids(N)};
    insert into public.profiles (id, username) values ${profiles(N, 'adm_n')};
    insert into public.devices (id, user_id, installation_id) values
      ('a0a0a0a0-0000-4000-8000-0000000000f1', '${N[0]}', 'n1'), ('a0a0a0a0-0000-4000-8000-0000000000f2', '${N[1]}', 'n2'),
      ('a0a0a0a0-0000-4000-8000-0000000000f3', '${N[2]}', 'n3a'), ('a0a0a0a0-0000-4000-8000-0000000000f4', '${N[2]}', 'n3b'),
      ('a0a0a0a0-0000-4000-8000-0000000000f5', '${N[3]}', 'n4');
    insert into public.push_tokens (device_id, expo_push_token, disabled_at) values
      ('a0a0a0a0-0000-4000-8000-0000000000f1', 'ExponentPushToken[adm-secret-1]', null),
      ('a0a0a0a0-0000-4000-8000-0000000000f2', 'ExponentPushToken[adm-secret-2]', now()),
      ('a0a0a0a0-0000-4000-8000-0000000000f3', 'ExponentPushToken[adm-secret-3]', now()),
      ('a0a0a0a0-0000-4000-8000-0000000000f4', 'ExponentPushToken[adm-secret-4]', null);`],
  ['admin: notifications after', `${asAdmin(ADM)} select admin.notifications()::text as raw, admin.notifications() as r; reset role;`],

  // ---- admin.sync_health ----
  ['admin: sync health before', `${asAdmin(ADM)} select admin.sync_health(30) as r; reset role;`],
  ['admin: sync health seed', `
    insert into auth.users values ('${SY}');
    insert into public.profiles (id, username) values ('${SY}', 'adm_sync');
    ${syncSet('adm-s1', at(1, '23:59'), { attempts: 1, queued: `${at(1, '23:59')} - interval '30 seconds'`, wait: 30 })}
    ${syncSet('adm-s2', at(0, '00:01'), { attempts: 3, queued: `${at(0, '00:01')} - interval '2 hours'`, wait: 7200 })}
    ${syncSet('adm-s3', at(0, '00:02'), { wait: 540 })}
    ${syncSet('adm-s4', at(0, '00:03'), { attempts: 2, queued: `${at(0, '00:03')} + interval '1 hour'`, wait: 0 })}
    ${syncSet('adm-s5', at(40, '12:00'), { attempts: 1 })}
    ${reject('adm-x1', 'too_long', at(1, '12:00'))}
    ${reject('adm-x2', 'bad_times', at(0, '01:00'), at(0, '02:00'))}
    ${reject('adm-x3', 'too_long', at(45, '12:00'))}`],
  ['admin: sync health after', `${asAdmin(ADM)} select admin.sync_health(30) as r, admin.sync_health(365) as year, admin.sync_health(0) as one, admin.sync_health(null) as dflt; reset role;
    select round((percentile_cont(0.5) within group (order by greatest(extract(epoch from s.received_at - coalesce(s.queued_at, s.ended_at)), 0)))::numeric, 0)::float8 as oracle_median,
           round(max(greatest(extract(epoch from s.received_at - coalesce(s.queued_at, s.ended_at)), 0))::numeric, 0)::float8 as oracle_slowest,
           round(avg(s.upload_attempts), 1)::float8 as oracle_attempts
      from public.sets s where s.received_at >= ${at(29, '00:00')};`],

  ['admin: removing someone from the list ends access on the next call, even with an old admin token', `
    delete from private.admins where user_id = '${ADM}';
    select private.is_admin() as still_admin_for_nobody;`],
];

const n = (o, k) => Number(o[k]);
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const first = (r, key) => r.find((rows) => rows[0] && key in rows[0])[0][key];

export const adminChecks = {
  'admin: overview before the scenario sets': (r) => {
    const row = r.find((rows) => rows[0] && 'o' in rows[0])[0];
    before = { ...row.o, ranges: { week: row.week, one: row.one, year: row.year } };
    ok(before.time_zone === NY && before.days === 30, JSON.stringify(before));
  },
  'admin: overview after the scenario sets': (r) => {
    const o = first(r, 'o');
    const d = (k) => n(o, k) - n(before, k);
    ok(d('total_users') === 6, `total_users +${d('total_users')}`);
    // Signed up today (two admins and U1), 3 days ago (U2), 10 days ago (U3), 40 days ago (U4).
    ok(d('new_users_week') === 4, `new_users_week +${d('new_users_week')}`);
    ok(d('new_users') === 5, `new_users (30 days) +${d('new_users')}`);
    // Only U1 logged a set today: 00:01 and 00:02 count as today, 23:59 the night before does not.
    ok(d('active_today') === 1, `active_today +${d('active_today')}`);
    ok(d('sets_today') === 2 && d('reps_today') === 7, `today: ${d('sets_today')} sets, ${d('reps_today')} reps`);
    // Active means at least one set that day, counted once however many sets: U1 (two today, one yesterday) and U2.
    ok(d('active_week') === 2, `active_week +${d('active_week')}`);
    ok(d('active_month') === 3, `active_month +${d('active_month')} (U1, U2, and U3 twenty days ago)`);
    ok(d('sets_total') === 6 && d('reps_total') === 33, `all time: ${d('sets_total')} sets, ${d('reps_total')} reps`);
    ok(d('sets') === 5 && d('reps') === 25, `last 30 days: ${d('sets')} sets, ${d('reps')} reps`);
    ok(d('new_users') >= d('new_users_week'), 'the 30 day signups include the week');
  },
  'admin: the range follows p_days and is clamped to 1..365': (r) => {
    const row = r.find((rows) => rows[0] && 'week' in rows[0])[0];
    ok(row.week.days === 7 && row.one.days === 1 && row.year.days === 365, JSON.stringify(row));
    ok(row.zero.days === 1 && row.negative.days === 1 && row.huge.days === 365 && row.dflt.days === 30, JSON.stringify(row));
    // 7 days back reaches the set from 3 days ago but not the one from 20 days ago; 1 day is just today.
    const gained = (k) => n(row[k], 'sets') - n(before.ranges[k], 'sets');
    ok(gained('week') === 4 && gained('one') === 2, `week +${gained('week')}, one day +${gained('one')}`);
    ok(gained('year') === 6, `a year reaches the 45 day old set: +${gained('year')}`);
  },
  'admin: an admin keeps app permissions (rows through row-level security and app RPCs)': (r) => {
    const row = r.find((rows) => rows[0] && 'profiles_seen' in rows[0])[0];
    ok(Number(row.profiles_seen) >= 6 && row.free === true && row.taken === false, JSON.stringify(row));
  },
  'admin: the token hook gives role admin only to someone on the list': (r) => {
    const row = r.find((rows) => rows[0] && 'listed' in rows[0])[0];
    ok(row.listed.claims.role === 'admin' && row.listed.claims.sub === ADM, 'a listed user gets role admin and keeps the other claims');
    ok(row.regular.claims.role === 'authenticated', 'a regular user keeps role authenticated');
    ok(row.nobody.claims.role === 'authenticated', 'no user id leaves the token alone');
    ok(!('claims' in row.no_claims), 'an event without claims comes back unchanged');
  },
  // ---- daily ----
  'admin: daily before': (r) => { dailyBefore = first(r, 'r'); },
  'admin: daily after': (r) => {
    const row = r.find((rows) => rows[0] && 'one' in rows[0])[0];
    const rows = (x) => Object.fromEntries(x.rows.map((d) => [d.day, d]));
    ok(row.r.rows.length === 14 && row.r.days === 14 && row.r.rows[0].day < row.r.rows[13].day, 'fourteen days, oldest first, including today');
    const was = rows(dailyBefore);
    const nowRows = rows(row.r);
    const dayN = (n) => Object.keys(nowRows).sort()[13 - n];
    const delta = (n, k) => Number(nowRows[dayN(n)][k]) - Number(was[dayN(n)][k]);
    // Two days ago: D1 at 00:01 and 23:59, D2 at midday: two people, three sets, ten reps; D1 signed up that day.
    ok(delta(2, 'active_users') === 2 && delta(2, 'sets') === 3 && delta(2, 'reps') === 10 && delta(2, 'new_users') === 1,
      `two days ago: ${JSON.stringify(['active_users', 'sets', 'reps', 'new_users'].map((k) => delta(2, k)))}`);
    // Yesterday: only D1's set at exactly midnight, which belongs to the new day.
    ok(delta(1, 'active_users') === 1 && delta(1, 'sets') === 1 && delta(1, 'reps') === 4 && delta(1, 'new_users') === 0,
      `yesterday: ${JSON.stringify(['active_users', 'sets', 'reps', 'new_users'].map((k) => delta(1, k)))}`);
    // Today: D2's set at exactly midnight; D2 signed up today.
    ok(delta(0, 'active_users') === 1 && delta(0, 'sets') === 1 && delta(0, 'reps') === 1 && delta(0, 'new_users') === 1,
      `today: ${JSON.stringify(['active_users', 'sets', 'reps', 'new_users'].map((k) => delta(0, k)))}`);
    for (let n = 3; n < 14; n++) ok(['active_users', 'sets', 'reps', 'new_users'].every((k) => delta(n, k) === 0), `day ${n} ago should not change`);
    ok(row.one.days === 1 && row.one.rows.length === 1 && row.neg.days === 1 && row.dflt.days === 30 && row.dflt.rows.length === 30, 'p_days default and floor');
    ok(row.huge.days === 365 && row.huge.rows.length === 365, 'p_days is clamped to 365');
    ok(row.one.rows[0].day === row.r.rows[13].day, 'one day is today');
  },
  'admin: a set lands on its New York day across both daylight saving changes': (r) => {
    const got = r.find((rows) => rows[0] && 'day' in rows[0] && 'sets' in rows[0]).map((x) => `${x.day}:${x.sets}`).join();
    ok(got === '2026-10-31:1,2026-11-01:2,2026-11-02:1,2027-03-13:1,2027-03-14:2,2027-03-15:1', got);
  },

  // ---- retention ----
  'admin: retention before': (r) => { retentionBefore = first(r, 'r'); },
  'admin: retention after': (r) => {
    const row = r.find((rows) => rows[0] && 'r' in rows[0])[0];
    const a = row.r;
    const gained = (k, f) => Number(a[k][f]) - Number(retentionBefore[k][f]);
    // Day 1 is measurable for the 40 day and 7 day cohorts (R1-R5): R1, R2 and R4 came back the very next day.
    // R5 logged late on signup day and on day 2, which is not day 1. R6 signed up yesterday: day 1 is today, not over.
    ok(gained('day1', 'eligible') === 5 && gained('day1', 'retained') === 3, `day 1: +${gained('day1', 'eligible')} eligible, +${gained('day1', 'retained')} retained`);
    // Day 7 is measurable only for the 40 day cohort (the 7 day cohort reaches it today). Only R1 logged exactly 7 days later.
    ok(gained('day7', 'eligible') === 3 && gained('day7', 'retained') === 1, `day 7: +${gained('day7', 'eligible')}, +${gained('day7', 'retained')}`);
    // Day 30: R1 and R3 logged exactly 30 days later. R3's set was at 23:59 that day.
    ok(gained('day30', 'eligible') === 3 && gained('day30', 'retained') === 2, `day 30: +${gained('day30', 'eligible')}, +${gained('day30', 'retained')}`);
    for (const k of ['day1', 'day7', 'day30']) {
      const x = a[k];
      ok(x.percent === (x.eligible > 0 ? Math.round((1000 * x.retained) / x.eligible) / 10 : null), `${k} percent matches its counts: ${JSON.stringify(x)}`);
    }
    const cohort = (day) => a.cohorts.find((c) => c.signup_day === row[`d${day}`]);
    const c40 = cohort(40), c7 = cohort(7), c1 = cohort(1);
    // R1-R3 plus U4 from the first scenario, who signed up the same day and never logged a set.
    ok(c40.size === 4 && c40.day1 === 2 && c40.day7 === 1 && c40.day30 === 2, JSON.stringify(c40));
    ok(c7.size === 2 && c7.day1 === 1 && c7.day7 === null && c7.day30 === null, `not yet measurable shows null: ${JSON.stringify(c7)}`);
    ok(c1.size === 1 && c1.day1 === null, `yesterday's cohort has no day 1 yet even though R6 logged today: ${JSON.stringify(c1)}`);
  },

  // ---- challenges ----
  'admin: challenges before': (r) => { challengesBefore = first(r, 'r'); },
  'admin: challenges after': (r) => {
    const row = r.find((rows) => rows[0] && 'year' in rows[0])[0];
    const a = row.r;
    const gained = (k) => Number(a[k]) - Number(challengesBefore[k]);
    // In the 30 day range: A (created 23:59 two days ago, completed 00:01 yesterday) and B (created 00:01 today). C is 45 days old.
    ok(gained('created') === 2 && gained('completed') === 1, `+${gained('created')} created, +${gained('completed')} completed`);
    // Invited: A has three (accepted, declined, still waiting), B has two (accepted, forfeited after accepting). Creators are not invites.
    ok(gained('invites_sent') === 5 && gained('invites_accepted') === 3, `+${gained('invites_sent')} sent, +${gained('invites_accepted')} accepted`);
    ok(a.acceptance_percent === Math.round((1000 * a.invites_accepted) / a.invites_sent) / 10, `acceptance rate matches its counts: ${JSON.stringify([a.acceptance_percent, a.invites_accepted, a.invites_sent])}`);
    const oracle = r.find((rows) => rows[0] && 'oracle_avg' in rows[0])[0].oracle_avg;
    ok(Number(a.average_participants) === oracle, `average participants ${a.average_participants} vs ${oracle}`);
    const byDay = (x) => Object.fromEntries(x.rows.map((d) => [d.day, d]));
    const was = byDay(challengesBefore), now = byDay(a);
    const days = Object.keys(now).sort();
    const d = (n, k) => Number(now[days[29 - n]][k]) - Number(was[days[29 - n]][k]);
    ok(d(2, 'created') === 1 && d(2, 'completed') === 0, `two days ago: ${d(2, 'created')} created`);
    ok(d(1, 'created') === 0 && d(1, 'completed') === 1, `yesterday: completed ${d(1, 'completed')}`);
    ok(d(0, 'created') === 1 && d(0, 'completed') === 0, `today: created ${d(0, 'created')}`);
    ok(a.rows.length === 30 && row.one.rows.length === 1 && row.dflt.days === 30, 'range shape');
    // A year reaches C (created 45 days ago) as well.
    ok(Number(row.year.created) - Number(a.created) >= 1 && Number(row.year.invites_sent) - Number(a.invites_sent) >= 2, 'a year reaches the 45 day old challenge and its invites');
  },

  // ---- notifications ----
  'admin: notifications before': (r) => { notificationsBefore = first(r, 'r'); },
  'admin: notifications after': (r) => {
    const row = r.find((rows) => rows[0] && 'raw' in rows[0])[0];
    const a = row.r;
    const gained = (k) => Number(a[k]) - Number(notificationsBefore[k]);
    // N1 one live token: on. N2 only a disabled token: off. N3 one disabled and one live device: on. N4 a device with no token: off. N5 none: off.
    ok(gained('total_users') === 5 && gained('push_on') === 2 && gained('push_off') === 3, `+${gained('total_users')} users, +${gained('push_on')} on, +${gained('push_off')} off`);
    ok(a.push_on + a.push_off === a.total_users, 'on and off add up to everyone');
    ok(a.percent_on === Math.round((1000 * a.push_on) / a.total_users) / 10, 'percent matches its counts');
    ok(!/ExponentPushToken|adm-secret/.test(row.raw), 'no token is ever returned');
  },

  // ---- sync health ----
  'admin: sync health before': (r) => { syncBefore = first(r, 'r'); },
  'admin: sync health after': (r) => {
    const row = r.find((rows) => rows[0] && 'year' in rows[0])[0];
    const a = row.r;
    const gained = (k) => Number(a[k]) - Number(syncBefore[k]);
    // In range: s1 (first try, 30 s), s2 (third try, 2 h), s3 (older build, no attempts, 9 min), s4 (second try, queued "after" it arrived: wait floors at 0).
    ok(gained('accepted') === 4 && gained('first_try') === 1 && gained('reported_attempts') === 3, `+${gained('accepted')} accepted, +${gained('first_try')} first try, +${gained('reported_attempts')} reporting`);
    ok(gained('arrived_over_1h') === 1, `+${gained('arrived_over_1h')} arrived over an hour late`);
    // Refused: x1 yesterday (open), x2 today (dismissed). x3 is 45 days old.
    ok(gained('rejected') === 2 && gained('rejected_open') === 1, `+${gained('rejected')} refused, +${gained('rejected_open')} open`);
    const reasons = (x) => Object.fromEntries(x.rejected_by_reason.map((q) => [q.reason, q.sets]));
    const dr = (k) => (reasons(a)[k] || 0) - (reasons(syncBefore)[k] || 0);
    ok(dr('too_long') === 1 && dr('bad_times') === 1, `reasons: too_long +${dr('too_long')}, bad_times +${dr('bad_times')}`);
    const mine = a.by_app_version.find((v) => v.app_version === 'adm-1');
    ok(mine && mine.accepted === 4 && mine.first_try === 1 && mine.reported_attempts === 3 && mine.rejected === 2, JSON.stringify(mine));
    ok(a.first_try_percent === Math.round((1000 * a.first_try) / a.reported_attempts) / 10, 'first try percent matches its counts');
    const oracle = r.find((rows) => rows[0] && 'oracle_median' in rows[0])[0];
    ok(a.wait_median_s === oracle.oracle_median && a.wait_slowest_s === oracle.oracle_slowest && a.average_attempts === oracle.oracle_attempts,
      `${JSON.stringify([a.wait_median_s, a.wait_slowest_s, a.average_attempts])} vs ${JSON.stringify(oracle)}`);
    ok(a.wait_slowest_s >= 7200, 'the two hour wait shows as the slowest');
    ok(Number(row.year.rejected) - Number(a.rejected) >= 1 && Number(row.year.accepted) - Number(a.accepted) >= 1, 'a year reaches the 40 and 45 day old rows');
    ok(row.one.days === 1 && row.dflt.days === 30, 'range shape');
  },
  'admin: Auth can run the token hook': (r) => ok(r[0][0].hook.claims.role === 'admin', JSON.stringify(r)),
  'admin: removing someone from the list ends access on the next call, even with an old admin token': (r) => {
    ok(r[0][0].still_admin_for_nobody === false, 'with no signed-in caller nobody is an admin');
  },
};

// ---------------------------------------------------------------------------------------------------
// The guard
// ---------------------------------------------------------------------------------------------------

const GATE = /\bbegin\s+if\s+not\s+private\.is_admin\(\)\s+then\s+raise\s+exception\b/i;
const API_ROLES = ['anon', 'authenticated'];

/** Everything wrong with a schema, as plain sentences. Empty means the schema is locked down. */
export async function adminSchemaProblems(db, schema = 'admin') {
  const problems = [];
  const q = async (sql, params) => (await db.query(sql, params)).rows;

  const fns = await q(
    `select p.oid, p.proname as name, pg_get_function_identity_arguments(p.oid) as args, p.prokind, l.lanname as lang,
            p.prosecdef as definer, p.prosrc as src, p.proconfig as config, p.proacl is null as acl_default
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
      where n.nspname = $1 order by 2, 3`,
    [schema],
  );
  for (const f of fns) {
    const who = `${schema}.${f.name}(${f.args})`;
    if (f.lang !== 'plpgsql') problems.push(`${who} must be plpgsql so the gate is the first statement`);
    if (!f.definer) problems.push(`${who} must be SECURITY DEFINER`);
    if (!(f.config || []).some((c) => /^search_path=("")?$/.test(c))) problems.push(`${who} must set search_path = ''`);
    if (!GATE.test(f.src)) problems.push(`${who} must begin with: if not private.is_admin() then raise exception ...`);
    // A null ACL is the default: PUBLIC may execute.
    if (f.acl_default) problems.push(`${who} has default privileges, so PUBLIC can execute it. Revoke from public, anon, authenticated`);
    for (const role of API_ROLES) {
      if ((await q(`select has_function_privilege($1, $2::oid, 'EXECUTE') as x`, [role, f.oid]))[0].x) {
        problems.push(`${role} can execute ${who}`);
      }
    }
    if ((await q(`select exists (select 1 from aclexplode((select proacl from pg_proc where oid = $1)) a where a.grantee = 0) as x`, [f.oid]))[0].x) {
      problems.push(`PUBLIC can execute ${who}`);
    }
  }

  for (const role of API_ROLES) {
    for (const priv of ['USAGE', 'CREATE']) {
      if ((await q(`select has_schema_privilege($1, $2, $3) as x`, [role, schema, priv]))[0].x) {
        problems.push(`${role} has ${priv} on schema ${schema}`);
      }
    }
  }
  if ((await q(`select exists (select 1 from aclexplode((select nspacl from pg_namespace where nspname = $1)) a where a.grantee = 0) as x`, [schema]))[0].x) {
    problems.push(`PUBLIC has a privilege on schema ${schema}`);
  }

  const rels = await q(
    `select c.oid, c.relname as name, c.relkind as kind from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = $1 and c.relkind in ('r', 'v', 'm', 'f', 'p', 'S') order by 2`,
    [schema],
  );
  for (const r of rels) {
    const fn = r.kind === 'S' ? 'has_sequence_privilege' : 'has_table_privilege';
    const privs = r.kind === 'S' ? ['USAGE', 'SELECT', 'UPDATE'] : ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
    for (const role of API_ROLES) {
      for (const priv of privs) {
        if ((await q(`select ${fn}($1, $2::oid, $3) as x`, [role, r.oid, priv]))[0].x) problems.push(`${role} has ${priv} on ${schema}.${r.name}`);
      }
    }
    if ((await q(`select exists (select 1 from aclexplode((select relacl from pg_class where oid = $1)) a where a.grantee = 0) as x`, [r.oid]))[0].x) {
      problems.push(`PUBLIC has a privilege on ${schema}.${r.name}`);
    }
  }
  return problems;
}

// Who calls, and how. Every one of these must be refused by every admin function. The refusal has to be a
// permission error (42501): empty data or a different error would not prove anything.
const DENIED_CALLERS = (listed, regular, removed) => [
  ['anon', `set role anon;`],
  ['a signed-in app user', `select set_config('request.jwt.claim.role','authenticated',false); set role authenticated; select set_config('request.jwt.claim.sub','${regular}',false);`],
  ['an admin on the list whose token still says role authenticated', `select set_config('request.jwt.claim.role','authenticated',false); set role authenticated; select set_config('request.jwt.claim.sub','${listed}',false);`],
  ['a user with a forged admin role who is not on the list', `select set_config('request.jwt.claim.role','admin',false); set role admin; select set_config('request.jwt.claim.sub','${regular}',false);`],
  ['the admin role with no signed-in user', `select set_config('request.jwt.claim.role','admin',false); set role admin; select set_config('request.jwt.claim.sub','',false);`],
  ['an admin removed from the list who still holds an admin token', `select set_config('request.jwt.claim.role','admin',false); set role admin; select set_config('request.jwt.claim.sub','${removed}',false);`],
];

async function callAs(db, prefix, call) {
  try {
    await db.exec(`${prefix} ${call}`);
    return null;
  } catch (e) {
    return e;
  } finally {
    await db.exec(`select set_config('request.jwt.claim.role','',false); select set_config('request.jwt.claim.sub','',false); reset role;`).catch(() => {});
  }
}

export async function assertAdminGuard(db, { steps, checks, assert }) {
  // 1. The schema is locked down and every function has the gate.
  const problems = await adminSchemaProblems(db, 'admin');
  assert.deepEqual(problems, [], `schema admin is not locked down:\n  ${problems.join('\n  ')}`);

  const fns = (
    await db.query(`select p.proname as name, p.pronargs as nargs from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'admin' order by 1`)
  ).rows;
  assert.ok(fns.length >= 1, 'expected at least one function in schema admin');

  // 2. Each function has a real test that runs it as an admin and asserts on what comes back.
  const behavioral = steps.filter(([title]) => typeof checks[title] === 'function');
  for (const f of fns) {
    const re = new RegExp(`\\badmin\\.${f.name}\\s*\\(`, 'i');
    const tested = behavioral.some(([, sql]) => typeof sql === 'string' && re.test(sql) && /set role admin;/i.test(sql));
    assert.ok(tested, `admin.${f.name} has no behavioral test run as the admin role (a checks[] step that calls it after "set role admin;")`);
  }

  // 3. Every caller who is not a listed admin is refused by every function, with a permission error.
  for (const f of fns) {
    const call = `select admin.${f.name}(${Array(f.nargs).fill('null').join(', ')});`;
    for (const [who, prefix] of DENIED_CALLERS(KEEP, U1, ADM)) {
      const err = await callAs(db, prefix, call);
      assert.ok(err, `${who} was allowed to call admin.${f.name}`);
      assert.equal(err.code, '42501', `${who} calling admin.${f.name} should get a permission error, got: ${err.code} ${err.message}`);
    }
  }

  // 4. The guard itself works: a schema that breaks every rule is reported, rule by rule.
  await db.exec(`
    create schema admin_probe;
    create function admin_probe.no_gate() returns integer language sql as $$ select 1 $$;
    grant usage on schema admin_probe to authenticated;
    grant execute on function admin_probe.no_gate() to authenticated;
    create table admin_probe.t (id integer);
    grant select on admin_probe.t to anon, public;`);
  try {
    const bad = (await adminSchemaProblems(db, 'admin_probe')).join('\n');
    for (const expected of [
      /must be plpgsql/, /must be SECURITY DEFINER/, /must set search_path/, /must begin with: if not private\.is_admin/,
      /authenticated can execute admin_probe\.no_gate/, /PUBLIC can execute admin_probe\.no_gate/,
      /authenticated has USAGE on schema admin_probe/, /anon has SELECT on admin_probe\.t/, /PUBLIC has a privilege on admin_probe\.t/,
    ]) {
      assert.match(bad, expected, `the guard missed a problem it must catch: ${expected}\n${bad}`);
    }
  } finally {
    await db.exec(`drop schema admin_probe cascade;`);
  }

  // 5. The allowlist and the gate functions are closed to every API role.
  const closed = (
    await db.query(`
      select has_table_privilege(r, 'private.admins', 'SELECT') or has_table_privilege(r, 'private.admins', 'INSERT')
             or has_table_privilege(r, 'private.admins', 'UPDATE') or has_table_privilege(r, 'private.admins', 'DELETE') as table_open,
             has_function_privilege(r, 'private.is_admin()', 'EXECUTE') as gate_open,
             has_function_privilege(r, 'private.user_is_admin(uuid)', 'EXECUTE') as lookup_open,
             has_function_privilege(r, 'private.custom_access_token_hook(jsonb)', 'EXECUTE') as hook_open,
             r
        from unnest(array['anon', 'authenticated', 'admin']) r`)
  ).rows;
  assert.deepEqual(closed.filter((x) => x.table_open || x.gate_open || x.lookup_open || x.hook_open), [], 'private.admins and the gate functions must be closed to anon, authenticated and admin');
  const helpers = (await db.query(`select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname like 'admin\\_%'`)).rows;
  assert.ok(helpers.length >= 3, 'expected the shared admin helpers in schema private');
  for (const h of helpers) {
    for (const role of ['anon', 'authenticated', 'admin']) {
      assert.equal((await db.query(`select has_function_privilege($1, $2::oid, 'EXECUTE') as x`, [role, h.oid])).rows[0].x, false, `${role} must not execute private.${h.proname}`);
    }
  }
  const hookOnlyAuth = (await db.query(`select has_function_privilege('supabase_auth_admin', 'private.custom_access_token_hook(jsonb)', 'EXECUTE') as x`)).rows[0].x;
  assert.equal(hookOnlyAuth, true, 'the Auth service role must be able to run the token hook');

  // 6. One-way inheritance: admin gets what authenticated has, authenticated gets nothing from admin.
  const roles = (await db.query(`select pg_has_role('admin', 'authenticated', 'USAGE') as admin_is_user, pg_has_role('authenticated', 'admin', 'MEMBER') as user_is_admin, pg_has_role('anon', 'admin', 'MEMBER') as anon_is_admin, (select rolsuper from pg_roles where rolname = 'admin') as super, (select rolcanlogin from pg_roles where rolname = 'admin') as login`)).rows[0];
  assert.deepEqual(roles, { admin_is_user: true, user_is_admin: false, anon_is_admin: false, super: false, login: false });
  assert.equal((await db.query(`select pg_has_role('authenticator', 'admin', 'SET') as x`)).rows[0].x, true, 'the API login role must be able to switch to admin');
}
