#!/usr/bin/env node
// Render RFC 0008 mockups at 1206 x 2622 (3x of 402 x 874 pt), quantized to 256 colors.
//
//   node docs/rfcs/assets/0008/src/capture.js
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const outDir = path.join(__dirname, '..');
const html = path.join(__dirname, 'acceptance.html');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rfc0008-'));

function findPlaywright() {
  const roots = [
    path.resolve(__dirname, '../../../../../../tools/preview/node_modules/playwright-core'),
    '/workspace/PushupCounter/tools/preview/node_modules/playwright-core',
  ];
  for (const p of roots) if (fs.existsSync(p)) return p;
  return require.resolve('playwright-core');
}

const { chromium } = require(findPlaywright());

async function shot(page, mode, dest) {
  const url = 'file://' + html + '?mode=' + encodeURIComponent(mode);
  await page.goto(url, { waitUntil: 'networkidle' });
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

(async () => {
  const chrome = process.env.PREVIEW_CHROME || '/usr/bin/google-chrome';
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] });
  const stills = [
    ['detail', 'mockup-detail.png'],
    ['today', 'mockup-today.png'],
    ['challenges', 'mockup-challenges.png'],
    ['friend', 'mockup-friend.png'],
    ['session', 'mockup-session.png'],
    ['post-set', 'mockup-post-set.png'],
    ['expired', 'mockup-expired.png'],
    ['push', 'mockup-push-reminder.png'],
  ];
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  for (const [mode, name] of stills) {
    const raw = path.join(tmp, name);
    await shot(page, mode, raw);
    quantize(raw, path.join(outDir, name));
  }
  await ctx.close();
  await browser.close();
  console.log('tmp', tmp);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
