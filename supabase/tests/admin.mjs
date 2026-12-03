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

let before = null; // overview numbers before the scenario's sets exist; checks compare against it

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
  const hookOnlyAuth = (await db.query(`select has_function_privilege('supabase_auth_admin', 'private.custom_access_token_hook(jsonb)', 'EXECUTE') as x`)).rows[0].x;
  assert.equal(hookOnlyAuth, true, 'the Auth service role must be able to run the token hook');

  // 6. One-way inheritance: admin gets what authenticated has, authenticated gets nothing from admin.
  const roles = (await db.query(`select pg_has_role('admin', 'authenticated', 'USAGE') as admin_is_user, pg_has_role('authenticated', 'admin', 'MEMBER') as user_is_admin, pg_has_role('anon', 'admin', 'MEMBER') as anon_is_admin, (select rolsuper from pg_roles where rolname = 'admin') as super, (select rolcanlogin from pg_roles where rolname = 'admin') as login`)).rows[0];
  assert.deepEqual(roles, { admin_is_user: true, user_is_admin: false, anon_is_admin: false, super: false, login: false });
  assert.equal((await db.query(`select pg_has_role('authenticator', 'admin', 'SET') as x`)).rows[0].x, true, 'the API login role must be able to switch to admin');
}
