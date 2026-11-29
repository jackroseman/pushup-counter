/**
 * Compare hosted Supabase advisor findings to supabase/advisor-allowlist.json.
 * Fails on a new WARN or ERROR in our schemas (or an Auth warning) that is not
 * allowlisted. INFO findings (unused indexes, RLS-with-no-policy) are documented
 * in the allowlist but do not fail the check.
 *
 * Usage:
 *   node supabase/tests/advisor-check.mjs
 *     Fetches security and performance advisors for
 *     SUPABASE_PROJECT_REF with SUPABASE_ACCESS_TOKEN.
 *   node supabase/tests/advisor-check.mjs --fixture path.json
 *     Compares a saved advisor payload (for tests).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultAllowlist = path.join(here, '..', 'advisor-allowlist.json');

export function flattenLints(payload) {
  const groups = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.lints)
      ? payload.lints
      : [];
  const out = [];
  for (const group of groups) {
    if (Array.isArray(group.findings)) {
      for (const f of group.findings) {
        out.push({
          name: group.name,
          level: (f.level || group.level || '').toUpperCase(),
          schema: f.metadata?.schema ?? group.metadata?.schema ?? null,
          entity: f.metadata?.name ?? f.metadata?.entity ?? group.metadata?.name ?? group.metadata?.entity ?? null,
          detail: f.detail || group.detail || group.title || group.name,
        });
      }
      continue;
    }
    {
      out.push({
        name: group.name,
        level: (group.level || '').toUpperCase(),
        schema: group.metadata?.schema ?? null,
        entity: group.metadata?.name ?? group.metadata?.entity ?? null,
        detail: group.detail || group.title || group.name,
      });
    }
  }
  return out;
}

function entityMatches(allowedEntities, entity) {
  if (!allowedEntities || allowedEntities.length === 0) return true;
  if (!entity) return false;
  return allowedEntities.includes(entity);
}

function isAllowed(finding, allow) {
  return allow.some((rule) => {
    if (rule.name !== finding.name) return false;
    if (rule.schema && rule.schema !== finding.schema) return false;
    if (!entityMatches(rule.entities, finding.entity)) return false;
    return true;
  });
}

function inScope(finding, allowlist) {
  const schemas = allowlist.schemas || ['public', 'private'];
  if (!finding.schema) return true; // Auth and project-level advisors
  return schemas.includes(finding.schema);
}

export function unexpectedFindings(payload, allowlist) {
  const failOn = new Set((allowlist.failOn || ['WARN', 'ERROR']).map((l) => l.toUpperCase()));
  const allow = allowlist.allow || [];
  return flattenLints(payload).filter(
    (f) => failOn.has(f.level) && inScope(f, allowlist) && !isAllowed(f, allow),
  );
}

export function formatUnexpected(findings) {
  return findings
    .map((f) => `  ${f.level} ${f.name}${f.schema ? ` ${f.schema}.${f.entity || ''}` : f.entity ? ` ${f.entity}` : ''}: ${f.detail}`)
    .join('\n');
}

// Management API documents only these two advisor routes. HEALTH is a category on
// a lint, not an endpoint; GET /v1/projects/{ref}/advisors/health returns 404.
export const ADVISOR_TYPES = ['security', 'performance'];

async function fetchAdvisors(ref, token) {
  const all = [];
  for (const type of ADVISOR_TYPES) {
    const url = `https://api.supabase.com/v1/projects/${ref}/advisors/${type}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`advisors/${type} failed: HTTP ${res.status}: ${body.slice(0, 400)}`);
    }
    const json = await res.json();
    all.push(...(json.lints || []));
  }
  return { lints: all };
}

function parseArgs(argv) {
  const out = { fixture: null, allowlist: defaultAllowlist };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--fixture') out.fixture = argv[++i];
    else if (argv[i] === '--allowlist') out.allowlist = argv[++i];
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const allowlist = JSON.parse(fs.readFileSync(args.allowlist, 'utf8'));
  let payload;
  if (args.fixture) {
    payload = JSON.parse(fs.readFileSync(args.fixture, 'utf8'));
  } else {
    const ref = process.env.SUPABASE_PROJECT_REF;
    const token = process.env.SUPABASE_ACCESS_TOKEN;
    if (!ref || !token) {
      throw new Error('SUPABASE_PROJECT_REF and SUPABASE_ACCESS_TOKEN are required, or pass --fixture');
    }
    payload = await fetchAdvisors(ref, token);
  }
  const unexpected = unexpectedFindings(payload, allowlist);
  if (unexpected.length) {
    console.error(`Advisor check failed: ${unexpected.length} new WARN/ERROR finding(s) not on the allowlist.\n${formatUnexpected(unexpected)}\nAdd a justified allowlist entry in the same PR, or fix the finding.`);
    process.exit(1);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
