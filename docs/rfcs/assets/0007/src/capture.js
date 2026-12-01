#!/usr/bin/env node
// Render RFC 0007 mockups.
// Static PNGs are 1206 x 2622 (3x of 402 x 874 pt), quantized to 256 colors.
// GIFs are 2x at 16 fps, assembled with ffmpeg.
//
//   node docs/rfcs/assets/0007/src/capture.js
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const outDir = path.join(__dirname, '..');
const html = path.join(__dirname, 'set-idle.html');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rfc0007-'));

function findPlaywright() {
  const roots = [
    path.resolve(__dirname, '../../../../../../tools/preview/node_modules/playwright-core'),
    path.resolve(__dirname, '../../../../../../../PushupCounter/tools/preview/node_modules/playwright-core'),
  ];
  for (const p of roots) if (fs.existsSync(p)) return p;
  return require.resolve('playwright-core');
}

const { chromium } = require(findPlaywright());

function urlFor(opts) {
  const q = new URLSearchParams(opts).toString();
  return 'file://' + html + '?' + q;
}

async function shot(page, opts, dest, scale) {
  await page.goto(urlFor(opts), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.screenshot({ path: dest, type: 'png' });
}

function quantize(src, dest) {
  const py = `
from PIL import Image
import sys
im = Image.open(sys.argv[1]).convert('RGB')
q = im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
q.save(sys.argv[2], optimize=True)
print(sys.argv[2], q.size)
`;
  const r = spawnSync('python3', ['-c', py, src, dest], { encoding: 'utf8' });
  if (r.status) {
    process.stderr.write(r.stderr || r.stdout);
    throw new Error('quantize failed');
  }
  process.stdout.write(r.stdout);
}

function gifFromFrames(pattern, dest, fps) {
  const palette = path.join(tmp, path.basename(dest, '.gif') + '-palette.png');
  let r = spawnSync(
    'ffmpeg',
    ['-y', '-framerate', String(fps), '-i', pattern, '-vf', 'palettegen=max_colors=128:reserve_transparent=0', palette],
    { encoding: 'utf8' },
  );
  if (r.status) throw new Error(r.stderr || 'palettegen failed');
  r = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      pattern,
      '-i',
      palette,
      '-lavfi',
      'paletteuse=dither=bayer:bayer_scale=3',
      '-loop',
      '0',
      dest,
    ],
    { encoding: 'utf8' },
  );
  if (r.status) throw new Error(r.stderr || 'paletteuse failed');
  console.log('wrote', dest, fs.statSync(dest).size);
}

(async () => {
  const chrome = process.env.PREVIEW_CHROME || '/usr/bin/google-chrome';
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });

  // --- 3x stills ---
  const stills = [
    [{ mode: 'counting', kind: 'ordinary' }, 'mockup-ordinary-counting.png'],
    [{ mode: 'countdown', kind: 'ordinary', t: '0' }, 'mockup-ordinary-countdown-5.png'],
    [{ mode: 'countdown', kind: 'ordinary', t: '2500' }, 'mockup-ordinary-countdown-3.png'],
    [{ mode: 'countdown', kind: 'challenge', t: '0' }, 'mockup-challenge-countdown-5.png'],
    [{ mode: 'dismissed', kind: 'ordinary', t: '180' }, 'mockup-ordinary-dismissed.png'],
    [{ mode: 'summary' }, 'mockup-summary.png'],
  ];
  const hi = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 });
  const hiPage = await hi.newPage();
  for (const [opts, name] of stills) {
    const raw = path.join(tmp, name);
    await shot(hiPage, opts, raw);
    quantize(raw, path.join(outDir, name));
  }
  await hi.close();

  // --- GIF frames at 2x, 16 fps ---
  const fps = 16;
  const step = Math.round(1000 / fps);
  const lo = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2 });
  const loPage = await lo.newPage();

  // Countdown GIF: 400ms of the live set, then 5s of the 5→1 ring, then a short hold on the summary.
  const cdDir = path.join(tmp, 'cd');
  fs.mkdirSync(cdDir);
  let i = 0;
  const intro = Math.round(0.4 * fps);
  for (let n = 0; n < intro; n++, i++) {
    await shot(loPage, { mode: 'counting', kind: 'ordinary' }, path.join(cdDir, `f${String(i).padStart(4, '0')}.png`));
  }
  for (let t = 0; t <= 5000; t += step, i++) {
    await shot(loPage, { mode: 'countdown', kind: 'ordinary', t: String(t) }, path.join(cdDir, `f${String(i).padStart(4, '0')}.png`));
  }
  const outro = Math.round(0.6 * fps);
  for (let n = 0; n < outro; n++, i++) {
    await shot(loPage, { mode: 'summary' }, path.join(cdDir, `f${String(i).padStart(4, '0')}.png`));
  }
  gifFromFrames(path.join(cdDir, 'f%04d.png'), path.join(outDir, 'mockup-ordinary-countdown.gif'), fps);

  // Dismiss GIF: 3 is showing, then a counted rep cancels the overlay and 18 rolls in.
  const dsDir = path.join(tmp, 'ds');
  fs.mkdirSync(dsDir);
  i = 0;
  const pre = Math.round(0.5 * fps);
  for (let n = 0; n < pre; n++, i++) {
    const t = 2000 + n * step;
    await shot(loPage, { mode: 'countdown', kind: 'ordinary', t: String(t) }, path.join(dsDir, `f${String(i).padStart(4, '0')}.png`));
  }
  for (let t = 0; t <= 180; t += step, i++) {
    await shot(loPage, { mode: 'dismissed', kind: 'ordinary', t: String(t) }, path.join(dsDir, `f${String(i).padStart(4, '0')}.png`));
  }
  const hold = Math.round(0.7 * fps);
  for (let n = 0; n < hold; n++, i++) {
    await shot(loPage, { mode: 'dismissed', kind: 'ordinary', t: '180' }, path.join(dsDir, `f${String(i).padStart(4, '0')}.png`));
  }
  gifFromFrames(path.join(dsDir, 'f%04d.png'), path.join(outDir, 'mockup-ordinary-dismiss.gif'), fps);

  await lo.close();
  await browser.close();

  // Remove superseded title-bar mockups from the first pass.
  for (const stale of [
    'mockup-ordinary-ends-in-5.png',
    'mockup-ordinary-countdown-strip.png',
    'mockup-challenge-ends-in-5.png',
  ]) {
    const p = path.join(outDir, stale);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      console.log('removed', p);
    }
  }
  console.log('tmp', tmp);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
