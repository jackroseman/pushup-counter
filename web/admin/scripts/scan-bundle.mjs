// Fails the build when the admin bundle could carry a secret (RFC 0014). Only the anon/publishable
// Supabase key may ever ship to a browser. Run: node scripts/scan-bundle.mjs [dir]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BANNED = [
  'service_role',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_MANAGEMENT_TOKEN',
  'SUPABASE_ACCESS_TOKEN',
  'EXPO_TOKEN',
  'RESEND_API_KEY',
  'VERCEL_TOKEN',
  'PRIVATE KEY',
];
// supabase-js itself mentions the bare prefix (it warns when a secret key is used in a browser), so only a
// full key shape counts.
const SECRET_KEY = /sb_secret_[\w-]{16,}/;
const JWT = /eyJ[\w-]{8,}\.(eyJ[\w-]{8,})\.[\w-]{8,}/g;

/** @param {string} dir @returns {string[]} */
function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** True when the token payload names any role other than the public anon one. */
/** @param {string} payload */
function nonAnonJwt(payload) {
  try {
    /** @type {unknown} */
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return !(typeof claims === 'object' && claims !== null && 'role' in claims && claims.role === 'anon');
  } catch {
    return true;
  }
}

/** @param {string} dir @returns {string[]} one message per problem; empty means clean */
export function scanBundle(dir) {
  const all = files(dir);
  if (all.length === 0) return [`${dir} has no files; build first`];
  const problems = [];
  for (const file of all) {
    const text = readFileSync(file, 'utf8');
    for (const marker of BANNED) {
      if (text.includes(marker)) problems.push(`${file}: contains "${marker}"`);
    }
    if (SECRET_KEY.test(text)) problems.push(`${file}: contains a Supabase secret key`);
    for (const match of text.matchAll(JWT)) {
      if (nonAnonJwt(match[1] ?? '')) problems.push(`${file}: contains a token that is not the public anon key`);
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] ?? new URL('../../public/admin', import.meta.url).pathname);
  const problems = scanBundle(dir);
  if (problems.length > 0) {
    process.stderr.write(`Admin bundle scan failed:\n${problems.map((p) => `  ${p}`).join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write(`Admin bundle scan OK (${String(files(dir).length)} files)\n`);
}
