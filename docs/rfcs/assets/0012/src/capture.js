#!/usr/bin/env node
// RFC 0012 frames, rendered from the real React Native Today screen in tools/preview.
// Native Alert.alert cannot render in the web preview, so overlay.js draws the iOS
// system alert over the real render. Fixtures are the preview's synthetic people;
// no real accounts or staging data are used.
//
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../../../../');
const OUT = path.resolve(__dirname, '..');
const preview = path.join(ROOT, 'tools/preview');
const overlay = require('./overlay');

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
  const q = spawnSync('python3', ['-c', `
from PIL import Image
import sys
im = Image.open(sys.argv[1]).convert('RGB')
im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(sys.argv[1], optimize=True)
`, dest], { encoding: 'utf8' });
  if (q.status) throw new Error(q.stderr);
  console.log('wrote', path.basename(dest));
}

function storePage(dest, store, subtitle) {
  const r = spawnSync('python3', [path.join(__dirname, 'store_page.py'), dest, store, subtitle], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr || r.stdout || 'store_page failed');
  console.log('wrote', path.basename(dest));
}

const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rfc0012-'));
let n = 0;

(async () => {
  process.chdir(preview);
  const { serve } = require(path.join(preview, 'lib/serve'));
  const { openApp } = require(path.join(preview, 'lib/browser'));
  const { WEB } = require(path.join(preview, 'lib/paths'));
  const { isoDay, DAY } = require(path.join(preview, 'mock/fixtures'));
  // The preview mock still answers my_progress. The app now calls my_progress_v2.
  // Map the same fixtures into the v2 shape so Today can load for these frames.
  const progressV2 = (_args, F) => {

    const p = F.progress;
    const byDay = {};
    const setCounts = {};
    let todaySetCount = 0;
    let bestId = null;
    let bestReps = -1;
    for (const s of F.history) {
      const day = isoDay(s.startedAt);
      byDay[day] = (byDay[day] || 0) + s.summary.totalReps;
      setCounts[s.id] = s.summary.totalReps;
      if (day === p.today) todaySetCount += 1;
      if (s.summary.totalReps > bestReps) { bestReps = s.summary.totalReps; bestId = s.id; }
    }
    const monday = F.now - ((new Date(F.now).getDay() + 6) % 7) * DAY;
    const weekStrip = [];
    for (let i = 0; i < 7; i++) {
      const date = isoDay(monday + i * DAY);
      const reps = byDay[date] || 0;
      weekStrip.push({ date, reps, target: 50, isToday: date === p.today, state: reps >= 50 ? 'done' : reps > 0 ? 'partial' : 'empty' });
    }
    const recentSets = F.history.slice(0, 10).map((s) => ({
      clientSetId: s.id, startedAt: s.startedAt, reps: s.summary.totalReps, isBest: s.id === bestId,
    }));
    return {
      timeZone: p.timeZone, today: p.today, todayReps: p.todayReps, todaySetCount,
      setCount: F.history.length, target: p.target, rest: p.rest, goalMet: p.goalMet,
      nextTarget: null, newestSetAway: false, currentStreak: p.currentStreak,
      longestStreak: p.longestStreak, lifetimeReps: p.lifetimeReps,
      nextMilestone: { current: p.lifetimeReps, target: 5000, earnedAny: true },
      records: p.records, weekStrip, recentSets, setCounts, program: p.program, enrollments: p.enrollments,
    };
  };
  const { url, close } = await serve(WEB);
  const { browser, context, page, errors } = await openApp(url, { user: 'regular', reduceMotion: true, rpc: { my_progress_v2: progressV2 } });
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
    await page.getByText('Start a set').first().waitFor({ timeout: 8000 });
    await out('current-today', 'CURRENT');
    await out('mockup-update-required', 'MOCKUP', {
      kind: 'alert',
      title: 'Please update Rep Royale',
      message: 'A new version is required to keep using the app.',
      buttons: [{ label: 'Update', style: 'bold' }],
    });
    storePage(path.join(OUT, 'mockup-opens-testflight.png'), 'TestFlight', 'Beta');
    storePage(path.join(OUT, 'mockup-opens-app-store.png'), 'App Store', 'Jack Roseman');
  } finally {
    await context.close(); await browser.close(); await close();
    if (errors.length) console.log('page errors', errors.length, errors[0]);
  }
})().catch((e) => { console.error(e); process.exit(1); });
