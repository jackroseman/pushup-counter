#!/usr/bin/env node
// RFC 0021 frames, rendered from the real React Native screens in tools/preview
// at commit d2479bd (origin/dev). The preview mock still answers my_progress;
// the app now calls my_progress_v2. This adapter maps the same fixtures into
// the v2 shape so Today can load. It is only for these frames.
//
// Current frames are the live session, How it works, and Settings screens.
// Mockup frames are HTML drawn to the same tokens, chrome, and layout as those
// screens (SessionScreen, FaceCentering, LevelView, HowItWorksScreen, Settings).
//
//   npm --prefix tools/preview run build
//   PREVIEW_CHROME=/usr/bin/google-chrome node docs/rfcs/assets/0021/src/capture.js

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../../../../');
const OUT = path.resolve(__dirname, '..');
const preview = path.join(ROOT, 'tools/preview');
const SRC = __dirname;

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

function progressV2(_args, F) {
  const { isoDay, DAY } = require(path.join(preview, 'mock/fixtures'));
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
    if (s.summary.totalReps > bestReps) {
      bestReps = s.summary.totalReps;
      bestId = s.id;
    }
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
}

const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rfc0021-'));
let n = 0;

async function shot(page, name, label) {
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.waitForTimeout(250);
  const raw = path.join(tmp, `raw-${++n}.png`);
  await page.screenshot({ path: raw });
  quantize(raw, path.join(OUT, `${name}.png`), label);
}

async function captureCurrent() {
  process.chdir(preview);
  const { serve } = require(path.join(preview, 'lib/serve'));
  const { openApp } = require(path.join(preview, 'lib/browser'));
  const { WEB } = require(path.join(preview, 'lib/paths'));
  const { url, close } = await serve(WEB);
  const { browser, context, page, errors } = await openApp(url, {
    user: 'regular',
    reduceMotion: true,
    rpc: { my_progress_v2: progressV2 },
  });
  page.setDefaultTimeout(20000);
  try {
    await page.waitForTimeout(1800);
    await page.getByText('Start a set').first().waitFor({ timeout: 12000 });
    await page.evaluate(() => window.previewSim && window.previewSim.lean());
    await page.getByText(/^(Start a set|Start another set)$/).first().click();
    await page.waitForTimeout(1800);
    await page.getByText('Lay your phone flat').first().waitFor({ timeout: 12000 });
    await shot(page, 'current-lay-flat', 'CURRENT');

    await page.evaluate(() => window.previewSim && window.previewSim.flat());
    await page.waitForTimeout(1400);
    await page.getByText('Center your face').first().waitFor({ timeout: 20000 });
    await shot(page, 'current-calibrate', 'CURRENT');

    await page.getByText('Ready').first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(800);
    await shot(page, 'current-ready', 'CURRENT');

    await page.getByText('End set').first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(600);
    await shot(page, 'current-counting', 'CURRENT');

    await page.getByText('End set').first().click();
    await page.waitForTimeout(2500);
    await shot(page, 'current-summary', 'CURRENT');

    await page.getByText('Done').first().click();
    await page.waitForTimeout(2000);
    await page.getByLabel('Settings').last().click().catch(async () => {
      await page.getByText('You', { exact: true }).last().click();
      await page.waitForTimeout(1500);
      await page.getByLabel('Settings').last().click();
    });
    await page.waitForTimeout(1800);
    await page.getByText('Count out loud').first().waitFor({ timeout: 8000 });
    await shot(page, 'current-settings', 'CURRENT');
  } finally {
    await context.close();
    await browser.close();
    await close();
    if (errors.length) console.log('page errors', errors.length, errors[0]);
  }

  // How it works is reached from a set's info button. Open a fresh session for it.
  const again = await serve(WEB);
  const opened = await openApp(again.url, {
    user: 'regular',
    reduceMotion: true,
    rpc: { my_progress_v2: progressV2 },
  });
  try {
    await opened.page.waitForTimeout(1800);
    await opened.page.getByText('Start a set').first().click();
    await opened.page.waitForTimeout(1500);
    await opened.page.getByLabel('How it works').first().click();
    await opened.page.waitForTimeout(1200);
    await opened.page.getByText('How it works').first().waitFor({ timeout: 8000 });
    await shot(opened.page, 'current-howto', 'CURRENT');
  } finally {
    await opened.context.close();
    await opened.browser.close();
    await again.close();
  }
}

async function captureMockups() {
  const { launch } = require(path.join(preview, 'lib/browser'));
  const browser = await launch();
  // File pages ignore deviceScaleFactor in this Chrome, so render at 1x and
  // upscale to the same 3x size as the preview captures.
  const context = await browser.newContext({
    viewport: { width: 402, height: 874 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const html = 'file://' + path.join(SRC, 'mockups.html');
  await page.goto(html, { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    const images = [...document.images];
    await Promise.all(images.map((img) => (img.complete ? Promise.resolve() : new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    }))));
  });
  const frames = [
    'mockup-howto',
    'mockup-setup',
    'mockup-framing',
    'mockup-ready',
    'mockup-counting',
    'mockup-missing-wrists',
    'mockup-dim-light',
    'mockup-settings',
    'mockup-summary',
  ];
  for (const id of frames) {
    await page.evaluate((frameId) => {
      document.querySelectorAll('.phone').forEach((el) => {
        el.style.display = el.id === frameId ? 'flex' : 'none';
      });
      if (window.drawPoseOverlays) window.drawPoseOverlays();
    }, id);
    await page.waitForTimeout(150);
    const raw1 = path.join(tmp, `raw1-${++n}.png`);
    await page.locator(`#${id}`).screenshot({ path: raw1 });
    const raw = path.join(tmp, `raw-${n}.png`);
    const up = spawnSync('python3', ['-c', `
from PIL import Image
import sys
im = Image.open(sys.argv[1]).convert('RGB')
im.resize((im.width * 3, im.height * 3), Image.Resampling.LANCZOS).save(sys.argv[2])
`, raw1, raw], { encoding: 'utf8' });
    if (up.status) throw new Error(up.stderr || 'upscale failed');
    quantize(raw, path.join(OUT, `${id}.png`), 'MOCKUP');
  }
  await context.close();
  await browser.close();
}

(async () => {
  const mode = process.env.MODE || 'all';
  if (mode === 'all' || mode === 'current') await captureCurrent();
  if (mode === 'all' || mode === 'mockup') await captureMockups();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
