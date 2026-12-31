#!/usr/bin/env node
// RFC 0015 frames, rendered from the real React Native screens in tools/preview.
// MODE=current renders the app as it is. MODE=mockup renders it with render.patch applied
// (the proposed copy and states only). Failures come from Playwright routes that answer
// the preview's fake Supabase project with no answer, a 504, a 500, or nothing at all.
// Fixtures are the preview's synthetic people; no real accounts or server data are used.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(process.env.RENDER_ROOT || path.resolve(__dirname, '../../../../../'));
const OUT = path.resolve(__dirname, '..');
const preview = path.join(ROOT, 'tools/preview');
const overlay = require('./overlay');
const MODE = process.env.MODE || 'current';

function label(src, dest, text) {
  const py = `
from PIL import Image, ImageDraw, ImageFont
import sys
im = Image.open(sys.argv[1]).convert('RGB')
text = sys.argv[3]
bar_h = 54
bar = (255, 214, 10) if text == 'MOCKUP' else (44, 44, 46)
ink = (0, 0, 0) if text == 'MOCKUP' else (255, 255, 255)
canvas = Image.new('RGB', (im.width, im.height + bar_h), bar)
canvas.paste(im, (0, bar_h))
draw = ImageDraw.Draw(canvas)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 28)
box = draw.textbbox((0, 0), text, font=font)
draw.text(((im.width - (box[2]-box[0])) / 2, (bar_h - (box[3]-box[1])) / 2 - 2), text, fill=ink, font=font)
canvas = canvas.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
canvas.save(sys.argv[2], optimize=True)
`;
  const r = spawnSync('python3', ['-c', py, src, dest, text], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr || 'label failed');
  console.log('wrote', path.basename(dest));
}

// The preview mock still answers the old my_progress RPC. This builds a my_progress_v2
// document from the same fixture sets so Today renders.
function progressV2(_args, F) {
  const p = F.progress;
  const tz = 'America/New_York';
  const day = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz });
  const perDay = {};
  for (const s of p.sets) perDay[day(s.startedAt)] = (perDay[day(s.startedAt)] || 0) + s.countedReps;
  const today = p.today;
  const t = new Date(`${today}T12:00:00Z`);
  const monday = new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86400000);
  const weekStrip = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(monday.getTime() + i * 86400000).toISOString().slice(0, 10);
    const reps = date > today ? 0 : perDay[date] || 0;
    weekStrip.push({ date, reps, target: 50, isToday: date === today, state: reps >= 50 ? 'done' : reps > 0 ? 'partial' : 'empty' });
  }
  const sorted = [...p.sets].sort((a, b) => b.startedAt - a.startedAt);
  return {
    ...p,
    weekStrip,
    setCount: p.sets.length,
    todaySetCount: p.sets.filter((s) => day(s.startedAt) === today).length,
    recentSets: sorted.slice(0, 10).map((s) => ({ clientSetId: s.clientSetId, startedAt: s.startedAt, reps: s.countedReps, isBest: false })),
    setCounts: Object.fromEntries(p.sets.map((s) => [s.clientSetId, s.countedReps])),
  };
}

const json = (status, body) => (route) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const FAIL = {
  offline: (route) => route.abort('internetdisconnected'),
  gateway: json(504, { message: 'An invalid response was received from the upstream server' }),
  timeout: json(500, { code: '57014', message: 'canceling statement due to statement timeout' }),
  hang: () => {},
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rfc0015-'));
let n = 0;
async function run(opts, fn) {
  process.chdir(preview);
  const { serve } = require(path.join(preview, 'lib/serve'));
  const { openApp } = require(path.join(preview, 'lib/browser'));
  const { WEB, SUPABASE_URL } = require(path.join(preview, 'lib/paths'));
  const { url, close } = await serve(WEB);
  const s = await openApp(url, { reduceMotion: true, ...opts, rpc: { my_progress_v2: progressV2, ...(opts.rpc || {}) } });
  const { page, context, backend } = s;
  page.setDefaultTimeout(20000);
  const api = {
    page,
    fail: (what, kind) => context.route(`${SUPABASE_URL}/${what}`, FAIL[kind]),
    kind: (k, updated) => context.addInitScript(({ k, updated }) => { window.__rfcKind = k; window.__rfcUpdated = updated; }, { k, updated }),
    reload: async (ms = 2500) => { await page.reload({ waitUntil: 'commit' }); await page.waitForTimeout(ms); },
    tap: async (text, o = {}) => { const loc = o.label ? page.getByLabel(text, { exact: true }) : page.getByText(text, { exact: true }); await (o.last ? loc.last() : loc.first()).click(); await page.waitForTimeout(o.wait ?? 1800); },
    updated: new Date(backend.fixtures.now - 18 * 60000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }),
    out: async (name, text, ov) => {
      if (ov) await page.evaluate(overlay, ov);
      await page.waitForTimeout(300);
      const raw = path.join(tmp, `raw-${++n}.png`);
      await page.screenshot({ path: raw });
      label(raw, path.join(OUT, `${name}.png`), text);
    },
  };
  try {
    await page.waitForTimeout(2500);
    await fn(api);
  } finally {
    await context.close(); await s.browser.close(); await close();
  }
}

const signIn = (a) => a.page.getByText(/with Apple/).first().click();

async function current() {
  await run({ user: 'new' }, async (a) => {
    await a.fail('auth/v1/token*', 'gateway');
    await signIn(a); await a.page.waitForTimeout(1500);
    await a.out('current-signin-error', 'CURRENT');
  });
  await run({}, async (a) => {
    await a.fail('rest/v1/rpc/my_progress_v2', 'offline');
    await a.reload();
    await a.out('current-today-refresh-failed', 'CURRENT');
  });
  await run({}, async (a) => {
    for (const r of ['my_challenges', 'my_open_challenges', 'my_friends']) await a.fail(`rest/v1/rpc/${r}*`, 'timeout');
    await a.reload();
    await a.tap('Compete', { last: true });
    await a.tap('Challenges');
    await a.out('current-challenges-error', 'CURRENT');
  });
  await run({}, async (a) => {
    for (const r of ['my_challenges', 'my_open_challenges', 'my_friends']) await a.fail(`rest/v1/rpc/${r}*`, 'hang');
    await a.reload();
    await a.tap('Compete', { last: true });
    await a.tap('Challenges', { wait: 30000 });
    await a.out('current-challenges-hung', 'CURRENT');
  });
  await run({}, async (a) => {
    await a.fail('rest/v1/profiles*', 'gateway');
    await a.reload(4000);
    await a.out('current-account-failed', 'CURRENT');
  });
}

async function mockup() {
  await run({ user: 'new' }, async (a) => {
    await a.fail('auth/v1/token*', 'hang');
    await signIn(a); await a.page.waitForTimeout(800);
    await a.out('mockup-signin-busy', 'MOCKUP');
  });
  await run({ user: 'new' }, async (a) => {
    await a.kind('offline'); await a.reload(2000);
    await a.fail('auth/v1/token*', 'offline');
    await signIn(a); await a.page.waitForTimeout(1500);
    await a.out('mockup-signin-offline', 'MOCKUP');
  });
  await run({ user: 'new' }, async (a) => {
    await a.fail('auth/v1/token*', 'gateway');
    await signIn(a); await a.page.waitForTimeout(1500);
    await a.out('mockup-signin-server', 'MOCKUP');
  });
  await run({}, async (a) => {
    await a.kind('offline', a.updated);
    await a.fail('rest/v1/rpc/my_progress_v2', 'offline');
    await a.reload();
    await a.out('mockup-today-stale', 'MOCKUP');
    await a.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('progress')).forEach((k) => localStorage.removeItem(k)));
    await a.reload();
    await a.out('mockup-today-offline', 'MOCKUP');
  });
  await run({ storage: {} }, async (a) => {
    await a.fail('rest/v1/rpc/my_progress_v2', 'gateway');
    await a.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('progress')).forEach((k) => localStorage.removeItem(k)));
    await a.reload();
    await a.out('mockup-today-server', 'MOCKUP');
  });
  await run({}, async (a) => {
    for (const r of ['my_challenges', 'my_open_challenges', 'my_friends']) await a.fail(`rest/v1/rpc/${r}*`, 'timeout');
    await a.reload();
    await a.tap('Compete', { last: true });
    await a.tap('Challenges');
    await a.out('mockup-challenges-server', 'MOCKUP');
  });
  await run({}, async (a) => {
    await a.fail('rest/v1/profiles*', 'gateway');
    await a.reload(4000);
    await a.out('mockup-account-failed', 'MOCKUP');
  });
  await run({}, async (a) => {
    await a.tap('Compete', { last: true });
    await a.tap('Challenges');
    await a.out('mockup-action-failed', 'MOCKUP', {
      kind: 'alert', title: "Couldn't accept the challenge", message: 'Check your connection and try again.',
      buttons: [{ label: 'Cancel' }, { label: 'Try again', style: 'bold' }],
    });
  });
}

(MODE === 'current' ? current() : mockup()).catch((e) => { console.error(e); process.exit(1); });
