#!/usr/bin/env node
// RFC 0010 frames, rendered from the real React Native screens in tools/preview.
// Native controls (action sheets, alerts) cannot render in the web preview, so overlay.js
// draws them over the real render. Fixtures are the preview's synthetic people; no real
// accounts or staging data are used.
//
//   MODE=current  current screens (no patch)
//   MODE=mockup   proposed frames (needs the local, uncommitted mockup-ui.patch applied)
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../../../../');
const OUT = path.resolve(__dirname, '..');
const preview = path.join(ROOT, 'tools/preview');
const overlay = require('./overlay');
const MODE = process.env.MODE || 'all';

function quantize(src, dest, label) {
  const py = `
from PIL import Image, ImageDraw, ImageFont
import sys
im = Image.open(sys.argv[1]).convert('RGB')
label = sys.argv[3]
bar_h = 54
bar = (255, 214, 10) if label == 'MOCKUP' else (44, 44, 46)
ink = (0, 0, 0) if label == 'MOCKUP' else (255, 255, 255)
canvas = Image.new('RGB', (im.width, im.height + bar_h), bar)
canvas.paste(im, (0, bar_h))
draw = ImageDraw.Draw(canvas)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 28)
bbox = draw.textbbox((0, 0), label, font=font)
draw.text(((im.width - (bbox[2]-bbox[0])) / 2, (bar_h - (bbox[3]-bbox[1])) / 2 - 2), label, fill=ink, font=font)
canvas.save(sys.argv[2], optimize=True)
`;
  const r = spawnSync('python3', ['-c', py, src, dest, label], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr || 'quantize failed');
  // 256 colours keeps the repo small (same as the rebrand frames).
  const q = spawnSync('python3', ['-c', `
from PIL import Image
import sys
im = Image.open(sys.argv[1]).convert('RGB')
im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(sys.argv[1], optimize=True)
`, dest], { encoding: 'utf8' });
  if (q.status) throw new Error(q.stderr);
  console.log('wrote', path.basename(dest));
}

const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rfc0010-'));
let n = 0;

let runs = 0;
async function run(opts, fn) {
  if (process.env.STOP_AFTER && runs >= Number(process.env.STOP_AFTER)) return;
  runs += 1;
  process.chdir(preview);
  const { serve } = require(path.join(preview, 'lib/serve'));
  const { openApp } = require(path.join(preview, 'lib/browser'));
  const { flowContext } = require(path.join(preview, 'lib/flowContext'));
  const { WEB } = require(path.join(preview, 'lib/paths'));
  const { url, close } = await serve(WEB);
  const { browser, context, page, errors } = await openApp(url, { user: 'regular', reduceMotion: true, ...opts });
  const ctx = flowContext({ page, outDir: tmp, reduceMotion: true });
  page.setDefaultTimeout(20000);
  const out = async (name, label, ov) => {
    if (ov) await page.evaluate(overlay, ov);
    else await page.evaluate(() => document.getElementById('mock-overlay')?.remove());
    await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await page.waitForTimeout(250);
    const raw = path.join(tmp, `raw-${++n}.png`);
    await page.screenshot({ path: raw });
    quantize(raw, path.join(OUT, `${name}.png`), label);
  };
  try {
    await page.waitForTimeout(1800);
    await fn({ page, ctx, out });
  } finally {
    await context.close(); await browser.close(); await close();
    if (errors.length) console.log('page errors', errors.length, errors[0]);
  }
}

const personSheet = (title, actions) => ({ kind: 'sheet', title, actions });
const REASONS = (name) => ({
  kind: 'sheet',
  title: `Report ${name}`,
  message: 'Why are you reporting this person?',
  actions: [
    { label: 'Offensive or inappropriate name' },
    { label: 'Harassment or bullying' },
    { label: 'Spam or a fake account' },
    { label: 'Something else' },
  ],
  cancel: 'Cancel',
});
const SENT = (name) => ({
  kind: 'alert', title: 'Report sent',
  message: `Thanks. We review every report within 24 hours. ${name} won't be told it was you.`,
  buttons: [{ label: `Block ${name}` }, { label: 'Done', style: 'bold' }],
});
const BLOCK = (name) => ({
  kind: 'alert', title: `Block ${name}?`,
  message: `${name} can't find you, add you or challenge you, and leaves your league. Challenges you share keep going.`,
  buttons: [{ label: 'Cancel' }, { label: 'Block', style: 'destructive' }],
});

(async () => {
  const stranger = { user_id: '88888888-8888-4888-8888-888888888888', username: 'rowan_t', display_name: 'Rowan', relation: 'none' };

  if (MODE !== 'mockup') {
    await run({}, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await out('current-league', 'CURRENT');
      await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
      await out('current-friends', 'CURRENT');
      await ctx.tap('Brett', { last: true, wait: 2000 });
      await out('current-friend', 'CURRENT');
    });
    await run({ rpc: { search_users: () => [stranger] } }, async ({ ctx, page, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
      await page.getByPlaceholder('Search').first().fill('row');
      await page.waitForTimeout(1500);
      await out('current-search', 'CURRENT');
    });
    await run({}, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Challenges', { last: true, wait: 1800 });
      await ctx.tap('Most reps this week', { last: true, wait: 2000 });
      await out('current-challenge', 'CURRENT');
    });
    await run({}, async ({ ctx, page, out }) => {
      await ctx.tap('You', { last: true, wait: 2000 });
      await ctx.tap('Settings', { label: true, last: true, wait: 2000 });
      await page.evaluate(() => document.querySelectorAll('div').forEach((el) => { if (el.scrollHeight > el.clientHeight + 40 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = el.scrollHeight; }));
      await page.waitForTimeout(400);
      await out('current-settings', 'CURRENT');
    });
    await run(inviteOpts(), async ({ out }) => out('current-invite', 'CURRENT'));
    // Today's block: Brett leaves Friends > Blocked, the league and the friend list.
    await run({ rpc: afterBlockRpc() }, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await out('after-block-league', 'CURRENT');
      await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
      await out('after-block-friends', 'CURRENT');
    });
  }

  if (MODE !== 'current') {
    await run({}, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
      await ctx.tap('Brett', { last: true, wait: 2000 });
      await out('mockup-friend-menu', 'MOCKUP', personSheet('Brett (@brett)', [
        { label: 'Report Brett…' }, { label: 'Block Brett', style: 'destructive' }, { label: 'Remove friend', style: 'destructive' },
      ]));
      await out('mockup-report-reasons', 'MOCKUP', REASONS('Brett'));
      await out('mockup-report-sent', 'MOCKUP', SENT('Brett'));
      await out('mockup-report-error', 'MOCKUP', {
        kind: 'alert', title: "Couldn't send the report",
        message: 'Check your connection and try again.',
        buttons: [{ label: 'Cancel' }, { label: 'Try again', style: 'bold' }],
      });
      await out('mockup-block-confirm', 'MOCKUP', BLOCK('Brett'));
    });
    await run({ rpc: { search_users: () => [stranger] } }, async ({ ctx, page, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
      await page.getByPlaceholder('Search').first().fill('row');
      await page.waitForTimeout(1500);
      await out('mockup-search-menu', 'MOCKUP', personSheet('Rowan (@rowan_t)', [
        { label: 'Add friend' }, { label: 'Report Rowan…' }, { label: 'Block Rowan', style: 'destructive' },
      ]));
    });
    await run({}, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
      await out('mockup-request-menu', 'MOCKUP', personSheet('Tara (@tara)', [
        { label: 'Add friend' }, { label: 'Ignore' }, { label: 'Report Tara…' }, { label: 'Block Tara', style: 'destructive' },
      ]));
    });
    await run({}, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Challenges', { last: true, wait: 1800 });
      await ctx.tap('Most reps this week', { last: true, wait: 2000 });
      await out('mockup-challenge-menu', 'MOCKUP', { kind: 'sheet', actions: [
        { label: 'Report or block a player…' }, { label: 'Leave challenge', style: 'destructive' },
      ] });
      await out('mockup-challenge-pick', 'MOCKUP', { kind: 'sheet', title: 'Report or block a player', actions: [
        { label: 'Jack' }, { label: 'Brett' },
      ], cancel: 'Cancel' });
    });
    await run({ rpc: afterBlockRpc() }, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Challenges', { last: true, wait: 1800 });
      await ctx.tap('Most reps this week', { last: true, wait: 2000 });
      await out('mockup-after-block-challenge', 'MOCKUP');
    });
    await run(inviteOpts(), async ({ out }) => {
      await out('mockup-invite-menu', 'MOCKUP', personSheet('Rowan (@rowan_t)', [
        { label: 'Report Rowan…' }, { label: 'Block Rowan', style: 'destructive' },
      ]));
    });
    await run({}, async ({ ctx, page, out }) => {
      await ctx.tap('You', { last: true, wait: 2000 });
      await ctx.tap('Settings', { label: true, last: true, wait: 2000 });
      await page.evaluate(() => document.querySelectorAll('div').forEach((el) => { if (el.scrollHeight > el.clientHeight + 40 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = el.scrollHeight; }));
      await page.waitForTimeout(400);
      await out('mockup-settings', 'MOCKUP');
    });
  }
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });

function inviteOpts() {
  return {
    path: 'invite/preview-token',
    rpc: {
      invite_preview: (_a, F) => ({
        status: 'ok',
        creator: { username: 'rowan_t', displayName: 'Rowan' },
        challenge: { id: 'c-link', kind: 'total', windowUnit: 'week', metric: null, durationS: null, status: 'active',
          startsAt: new Date(F.now - 86400000).toISOString(), endsAt: new Date(F.now + 4 * 86400000).toISOString(), players: 3, maxParticipants: 8 },
        scores: [{ username: 'rowan_t', displayName: 'Rowan', validReps: 74, metricValue: null }, { username: 'kai', displayName: 'Kai', validReps: 52, metricValue: null }],
        member: false,
      }),
    },
  };
}

// Brett is blocked: gone from the league and friend list, shown under Blocked, and hidden by name in
// the challenge they share (proposed).
function afterBlockRpc() {
  const BRETT = '22222222-2222-4222-8222-222222222222';
  return {
    my_friends: (_a, F) => F.friends.map((f) => (f.user_id === BRETT ? { ...f, relation: 'blocked' } : f)),
    my_league: (_a, F) => ({ ...F.league, total: F.league.total.filter((r) => r.userId !== BRETT).map((r, i) => ({ ...r, rank: i + 1 })) }),
    my_challenges: (args, F) => {
      const hide = (c) => ({ ...c, participants: c.participants.map((p) => (p.userId === BRETT ? { ...p, username: 'blocked', displayName: 'Blocked player' } : p)) });
      const list = F.challenges.map(hide);
      return args && args.p_battle ? list.filter((c) => c.id === args.p_battle) : list;
    },
  };
}
