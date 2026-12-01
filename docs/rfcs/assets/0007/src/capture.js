#!/usr/bin/env node
// Render RFC 0007 mockups at 1206 x 2622 (3x of 402 x 874 pt), stitch the
// countdown strip, and quantize to 256 colors (same as docs/rebrand/frames).
//
//   node docs/rfcs/assets/0007/src/capture.js
//
// Needs Google Chrome or Playwright Chromium, and the Inter font used by the
// rebrand frames. Inter is read from PUSHUP_INTER_FONT or a few known paths.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const outDir = path.join(__dirname, '..');
const html = path.join(__dirname, 'set-idle.html');

function findPlaywright() {
  const roots = [path.resolve(__dirname, '../../../../../../tools/preview/node_modules/playwright-core'), path.resolve(__dirname, '../../../../../../../PushupCounter/tools/preview/node_modules/playwright-core')];
  for (const p of roots) {
    if (fs.existsSync(p)) return p;
  }
  try {
    return require.resolve('playwright-core');
  } catch {
    throw new Error('playwright-core not found. Install it under tools/preview.');
  }
}

const { chromium } = require(findPlaywright());

const full = [
  ['ordinary', 'mockup-ordinary-counting.png'],
  ['ordinary-5', 'mockup-ordinary-ends-in-5.png'],
  ['challenge-5', 'mockup-challenge-ends-in-5.png'],
  ['summary', 'mockup-summary.png'],
];
const stripStates = ['ordinary-5', 'ordinary-4', 'ordinary-3', 'ordinary-2', 'ordinary-1'];

(async () => {
  const chrome = process.env.PREVIEW_CHROME || '/usr/bin/google-chrome';
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 });
  const page = await context.newPage();
  const tmp = {};
  for (const [state, name] of full) {
    await page.goto('file://' + html + '?state=' + state, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.waitForTimeout(200);
    const dest = path.join(outDir, name);
    await page.screenshot({ path: dest, type: 'png' });
    console.log('wrote', dest);
  }
  for (const state of stripStates) {
    await page.goto('file://' + html + '?state=' + state, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.waitForTimeout(200);
    const dest = path.join(outDir, `_${state}.png`);
    await page.screenshot({ path: dest, type: 'png' });
    tmp[state] = dest;
  }
  await browser.close();

  const py = `
from PIL import Image
from pathlib import Path
import os
dir = Path(${JSON.stringify(outDir)})
crop_h, gap = 330, 24
crops = []
for n in (5, 4, 3, 2, 1):
    im = Image.open(dir / f'_ordinary-{n}.png').convert('RGB')
    crops.append(im.crop((0, 0, im.size[0], crop_h)))
strip = Image.new('RGB', (1206, crop_h * 5 + gap * 4 + 48), (0, 0, 0))
y = 24
for c in crops:
    strip.paste(c, (0, y))
    y += crop_h + gap
strip.save('/tmp/rfc0007-strip.png')

def quantize(src, dest):
    im = Image.open(src).convert('RGB')
    q = im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    q.save(dest, optimize=True)
    print(dest, os.path.getsize(dest))

for name in [
    'mockup-ordinary-counting.png',
    'mockup-ordinary-ends-in-5.png',
    'mockup-challenge-ends-in-5.png',
    'mockup-summary.png',
]:
    quantize(dir / name, dir / name)
quantize('/tmp/rfc0007-strip.png', dir / 'mockup-ordinary-countdown-strip.png')
for p in dir.glob('_*.png'):
    p.unlink()
`
  const r = spawnSync('python3', ['-'], { input: py, encoding: 'utf8' });
  process.stdout.write(r.stdout || '');
  process.stderr.write(r.stderr || '');
  if (r.status) process.exit(r.status);
})();
