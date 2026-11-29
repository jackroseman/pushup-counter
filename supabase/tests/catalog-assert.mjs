/**
 * Catalog assertions for RFC 0003: every public/private function has search_path
 * set, every foreign key in those schemas has a covering index, and private
 * EXECUTE grants match the allowlist.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const allowlistPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'advisor-allowlist.json');

export function loadAllowlist() {
  return JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
}

export async function assertCatalogHardening(db, assert) {
  const missingPath = (
    await db.query(`
      select n.nspname as schema, p.proname as name,
             pg_get_function_identity_arguments(p.oid) as args
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private')
         and p.prokind in ('f', 'p')
         and (p.proconfig is null
              or not exists (
                select 1 from unnest(p.proconfig) c
                 where c like 'search_path=%'
              ))
       order by 1, 2, 3
    `)
  ).rows;
  assert.deepEqual(
    missingPath,
    [],
    `functions missing search_path:\n${missingPath.map((r) => `  ${r.schema}.${r.name}(${r.args})`).join('\n')}`,
  );

  const unindexed = (
    await db.query(`
      select n.nspname as schema, c.relname as table, con.conname as fkey
        from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
       where con.contype = 'f'
         and n.nspname in ('public', 'private')
         and not exists (
           select 1
             from pg_index i
            where i.indrelid = con.conrelid
              and i.indkey[0:array_length(con.conkey, 1) - 1] = con.conkey
         )
       order by 1, 2, 3
    `)
  ).rows;
  assert.deepEqual(
    unindexed,
    [],
    `foreign keys without a covering index:\n${unindexed.map((r) => `  ${r.schema}.${r.table} ${r.fkey}`).join('\n')}`,
  );

  const allow = loadAllowlist().authenticatedPrivateExecute.slice().sort();
  const granted = (
    await db.query(`
      select p.proname as name
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'private'
         and p.prokind = 'f'
         and has_function_privilege('authenticated', p.oid, 'EXECUTE')
       order by 1
    `)
  ).rows.map((r) => r.name);
  assert.deepEqual(
    granted,
    allow,
    `authenticated EXECUTE on private functions must match advisor-allowlist.json authenticatedPrivateExecute.\n  granted: ${JSON.stringify(granted)}\n  allow:   ${JSON.stringify(allow)}`,
  );

  const anonGranted = (
    await db.query(`
      select p.proname as name
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'private'
         and p.prokind = 'f'
         and has_function_privilege('anon', p.oid, 'EXECUTE')
       order by 1
    `)
  ).rows.map((r) => r.name);
  assert.deepEqual(anonGranted, [], `anon must not execute private functions: ${JSON.stringify(anonGranted)}`);
}
