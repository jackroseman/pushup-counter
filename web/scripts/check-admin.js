// Checks the /admin app's hosting rules (RFC 0014). Called by check.js, so CI and the Vercel build both run it.
// The Vercel config is always checked. The built bundle is checked when it exists, and must exist when
// REQUIRE_ADMIN_BUILD=1 (the Vercel build command sets it).
/* global __dirname */
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

async function checkAdmin() {
  const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));

  assert.ok(
    vercel.rewrites.some((r) => r.source === '/admin' && r.destination === '/admin/index.html'),
    '/admin must rewrite to /admin/index.html',
  );

  const headerFor = (source, key) => {
    const rule = vercel.headers.find((h) => h.source === source);
    assert.ok(rule, `missing headers rule for ${source}`);
    return rule.headers.find((h) => h.key === key)?.value;
  };
  assert.equal(headerFor('/admin(.*)', 'X-Robots-Tag'), 'noindex, nofollow', 'admin must be noindex');
  assert.equal(headerFor('/admin(.*)', 'Referrer-Policy'), 'no-referrer');
  assert.equal(headerFor('/admin(.*)', 'X-Content-Type-Options'), 'nosniff');
  for (const source of ['/admin', '/admin/', '/admin/index.html']) {
    assert.equal(headerFor(source, 'Cache-Control'), 'no-store', `${source} must not be cached`);
  }
  const csp = headerFor('/admin(.*)', 'Content-Security-Policy');
  assert.ok(csp, 'admin needs a Content-Security-Policy');
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), 'admin CSP must not allow inline or eval code');
  assert.match(csp, /(^|; )default-src 'none'(;|$)/);
  assert.match(csp, /(^|; )script-src 'self'(;|$)/);
  assert.match(csp, /(^|; )frame-ancestors 'none'(;|$)/);
  // The page may talk to itself and to the two Supabase projects, nothing else. (Which one a given build
  // uses is pinned in vite.config.ts: production builds read production, every other build reads staging.)
  const projects = JSON.parse(fs.readFileSync(path.join(root, 'admin', 'projects.json'), 'utf8'));
  const connect = /(?:^|; )connect-src ([^;]*)(?:;|$)/.exec(csp)?.[1].split(' ').sort();
  assert.deepEqual(connect, ["'self'", projects.production, projects.staging].sort(), 'admin connect-src must be exactly self and the two Supabase projects');

  const dist = path.join(root, 'public', 'admin');
  if (!fs.existsSync(dist)) {
    assert.notEqual(process.env.REQUIRE_ADMIN_BUILD, '1', 'public/admin is missing: the admin app did not build');
    return;
  }
  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex, nofollow"/, 'admin page must be noindex');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length > 0, 'admin page references no assets');
  for (const ref of refs) assert.ok(ref.startsWith('/admin/assets/'), `asset outside /admin/assets/: ${ref}`);
  assert.ok(!/<script(?![^>]*\ssrc=)/.test(html) && !/\sstyle=|<style/.test(html), 'admin page must have no inline script or style');

  const { scanBundle } = await import('../admin/scripts/scan-bundle.mjs');
  assert.deepEqual(scanBundle(dist), [], 'admin bundle scan failed');
}

module.exports = { checkAdmin };
