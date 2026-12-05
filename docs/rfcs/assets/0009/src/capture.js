#!/usr/bin/env node
// Capture RFC 0009 Today and Friends frames from the real preview app,
// using a read-only staging snapshot (see meta.json).
//
// From the repo root, after `npm --prefix tools/preview run build`:
//   PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0009/src/capture.js
//
// MODE=current  current Home and Friends (no incoming requests),
//               plus mockup-today-no-requests.png from the same Today shot
// MODE=mockup   proposed frames (requires the local, uncommitted Today patch)
// MODE=all      both (default)

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../../../../');
const SRC = __dirname;
const OUT = path.resolve(__dirname, '..');
const preview = path.join(ROOT, 'tools/preview');
const JACK = '18e745f6-6a8d-4ef6-9c10-ce8e9ff13e6a';
const NOW = new Date('2026-12-01T07:53:00-05:00').getTime();
const SEEN_AT = new Date('2026-11-30T12:00:00-05:00').getTime();

const openRows = JSON.parse(fs.readFileSync(path.join(SRC, 'open-challenges.json'), 'utf8'));
const league = JSON.parse(fs.readFileSync(path.join(SRC, 'league.json'), 'utf8'));
const friends = JSON.parse(fs.readFileSync(path.join(SRC, 'friends.json'), 'utf8'));
const incoming = JSON.parse(fs.readFileSync(path.join(SRC, 'incoming.json'), 'utf8'));
const longName = JSON.parse(fs.readFileSync(path.join(SRC, 'long-name.json'), 'utf8'));
const progress = JSON.parse(fs.readFileSync(path.join(SRC, 'progress.json'), 'utf8'));

const enrollment = {
  id: progress.enrollments[0].id,
  programId: null,
  customDailyReps: 50,
  startedOn: progress.enrollments[0].startedOn,
  endedOn: null,
  recordedTimeZone: 'America/New_York',
};

function baseRpc(extraFriends) {
  return {
    my_open_challenges: () => openRows,
    my_league: () => league,
    my_progress: () => progress,
    my_friends: () => [...(extraFriends || []), ...friends],
  };
}

function storage() {
  return {
    'pushupcounter.goal.v1': JSON.stringify([enrollment]),
    'pushupcounter.history.v1': JSON.stringify([]),
    'notification-banner-dismiss.v1': JSON.stringify({ count: 3, at: NOW }),
    'friends.seenAt.v1': String(SEEN_AT),
  };
}

function quantize(src, dest, label) {
  const py = `
from PIL import Image, ImageDraw, ImageFont
import sys
im = Image.open(sys.argv[1]).convert('RGB')
label = sys.argv[3]
if label:
    bar_h = 54
    bar = (255, 214, 10) if label == 'MOCKUP' else (44, 44, 46)
    ink = (0, 0, 0) if label == 'MOCKUP' else (255, 255, 255)
    canvas = Image.new('RGB', (im.width, im.height + bar_h), bar)
    canvas.paste(im, (0, bar_h))
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 28)
    except Exception:
        font = ImageFont.load_default()
    bbox = draw.textbbox((0, 0), label, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (im.width - tw) / 2
    y = (bar_h - th) / 2 - 2
    draw.text((x, y), label, fill=ink, font=font)
    im = canvas
im.save(sys.argv[2], optimize=True)
print(sys.argv[2], im.size)
`;
  const r = spawnSync('python3', ['-c', py, src, dest, label || ''], { encoding: 'utf8' });
  if (r.status) {
    process.stderr.write(r.stderr || r.stdout);
    throw new Error('quantize failed for ' + src);
  }
  process.stdout.write(r.stdout);
}

async function session(pageSetup) {
  process.chdir(preview);
  const { serve } = require(path.join(preview, 'lib/serve'));
  const { openApp } = require(path.join(preview, 'lib/browser'));
  const { flowContext } = require(path.join(preview, 'lib/flowContext'));
  const { WEB } = require(path.join(preview, 'lib/paths'));
  if (!fs.existsSync(path.join(WEB, 'index.html'))) {
    throw new Error('Preview is not built. Run npm --prefix tools/preview run build first.');
  }
  const { url, close } = await serve(WEB);
  const { browser, context, page, errors } = await openApp(url, pageSetup);
  const tmpDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rfc0009-'));
  const ctx = flowContext({ page, outDir: tmpDir, reduceMotion: true, recording: false });
  page.setDefaultTimeout(20000);
  return { url, close, browser, context, page, errors, ctx, tmpDir };
}

async function captureTodayAndFriends({ rpc, mockup, todayName, friendsName, scrollFriends }) {
  const { close, context, browser, page, errors, ctx, tmpDir } = await session({
    user: 'regular',
    now: NOW,
    rpc,
    storage: storage(),
    reduceMotion: true,
  });
  try {
    await page.waitForTimeout(2000);
    await ctx.waitFor('Today');
    await ctx.waitFor('Start a set');
    const todayRaw = await ctx.shot('today');
    quantize(todayRaw, path.join(OUT, todayName), mockup ? 'MOCKUP' : 'CURRENT');
    if (!mockup && todayName === 'current-today.png') {
      // Same Today pixels, MOCKUP label: the empty-state frame equals current Today.
      quantize(todayRaw, path.join(OUT, 'mockup-today-no-requests.png'), 'MOCKUP');
    }

    await ctx.tap('Compete', { last: true, wait: 1500 });
    await ctx.tap('Friends', { label: true, wait: 1500 });
    await page.waitForTimeout(800);
    if (scrollFriends) {
      const loc = page.getByText(scrollFriends, { exact: true }).first();
      await loc.waitFor({ timeout: 8000 });
      await loc.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
    }
    const friendsRaw = await ctx.shot('friends');
    quantize(friendsRaw, path.join(OUT, friendsName), mockup ? 'MOCKUP' : 'CURRENT');
    console.log('ok', todayName, friendsName);
  } catch (e) {
    console.error('FAILED', todayName, e.message);
    await page.screenshot({ path: path.join(OUT, 'zz-failed.png') }).catch(() => {});
    throw e;
  } finally {
    await context.close();
    await browser.close();
    await close();
    if (errors.length) console.log('page errors', errors.length, errors[0]);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function captureTodayOnly({ rpc, mockup, todayName, waitText }) {
  const { close, context, browser, page, errors, ctx, tmpDir } = await session({
    user: 'regular',
    now: NOW,
    rpc,
    storage: storage(),
    reduceMotion: true,
  });
  try {
    await page.waitForTimeout(2000);
    await ctx.waitFor('Today');
    if (waitText) await ctx.waitFor(waitText);
    const todayRaw = await ctx.shot('today');
    quantize(todayRaw, path.join(OUT, todayName), mockup ? 'MOCKUP' : 'CURRENT');
    console.log('ok', todayName);
  } catch (e) {
    console.error('FAILED', todayName, e.message);
    await page.screenshot({ path: path.join(OUT, 'zz-failed.png') }).catch(() => {});
    throw e;
  } finally {
    await context.close();
    await browser.close();
    await close();
    if (errors.length) console.log('page errors', errors.length, errors[0]);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

(async () => {
  const mode = process.env.MODE || 'all';
  if (mode === 'current' || mode === 'all') {
    await captureTodayAndFriends({
      rpc: baseRpc([]),
      mockup: false,
      todayName: 'current-today.png',
      friendsName: 'current-friends.png',
    });
  }
  if (mode === 'mockup' || mode === 'all') {
    await captureTodayAndFriends({
      rpc: baseRpc(incoming.slice(0, 1)),
      mockup: true,
      todayName: 'mockup-today-one.png',
      friendsName: 'mockup-friends-one.png',
    });
    await captureTodayAndFriends({
      rpc: baseRpc(incoming),
      mockup: true,
      todayName: 'mockup-today-many.png',
      friendsName: 'mockup-friends-many.png',
    });
    await captureTodayOnly({
      rpc: baseRpc(longName),
      mockup: true,
      todayName: 'mockup-today-long-name.png',
      waitText: 'Meghan Roseman-Montgomery',
    });
    // After accepting the newest request (Melissa), two remain on Home.
    // Melissa is now a friend, recently added.
    const remaining = incoming.slice(1);
    const accepted = {
      ...incoming[0],
      relation: 'friend',
      since: '2026-12-01T12:53:00+00:00',
    };
    await captureTodayAndFriends({
      rpc: baseRpc([...remaining, accepted]),
      mockup: true,
      todayName: 'mockup-today-after-accept.png',
      friendsName: 'mockup-friends-after-accept.png',
      scrollFriends: 'Just added',
    });
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
