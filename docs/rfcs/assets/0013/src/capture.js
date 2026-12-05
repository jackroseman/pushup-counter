#!/usr/bin/env node
// RFC 0013 frames, rendered from the real React Native screens in tools/preview.
// Native controls (action sheets, alerts) cannot render in the web preview, so overlay.js
// draws them over the real render. Fixtures are the preview's synthetic people; no real
// accounts or staging data are used.
//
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

const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rfc0013-'));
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


const setRow = (value, color) => (page) => page.evaluate(({ value, color }) => {
  const all = [...document.querySelectorAll('div,span')].filter((e) => e.children.length === 0);
  const title = all.find((e) => e.textContent.trim() === 'Sets backed up');
  if (!title) throw new Error('row not found');
  let row = title; for (let i = 0; i < 6; i++) { row = row.parentElement; if (row && [...row.querySelectorAll('div,span')].some((e) => e.children.length === 0 && /^(All|Not yet|No sets yet|Backing up|\d+ of \d+)$/.test(e.textContent.trim()))) break; }
  const v = window.__bk || [...row.querySelectorAll('div,span')].find((e) => e.children.length === 0 && /^(All|Not yet|No sets yet|Backing up|\d+ of \d+)$/.test(e.textContent.trim()));
  window.__bk = v; v.textContent = value; if (color) v.style.color = color;
}, { value, color });

async function toSettings({ ctx, page }) {
  await ctx.tap('You', { last: true, wait: 2000 });
  await ctx.tap('Settings', { label: true, last: true, wait: 2000 });
  await page.evaluate(() => document.querySelectorAll('div').forEach((el) => { if (el.scrollHeight > el.clientHeight + 40 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = el.scrollHeight; }));
  await page.waitForTimeout(400);
}

(async () => {
  await run({}, async (c) => {
    await toSettings(c);
    await c.out('current-settings', 'CURRENT');
    await setRow('2 waiting')(c.page);
    await c.out('mockup-settings-waiting', 'MOCKUP');
    await setRow('1 failed', '#FF9F0A')(c.page);
    await c.out('mockup-settings-attention', 'MOCKUP');
    await c.out('mockup-failed-set', 'MOCKUP', {
      kind: 'alert', title: '1 set could not be saved',
      message: 'Dec 1, 8:14 PM, 42 reps. The server said: this set is longer than 2 hours. It stays on this phone, but it does not count toward your totals.',
      buttons: [{ label: 'Contact support' }, { label: 'Close', style: 'bold' }],
    });
  });
})().catch((e) => { console.error(e); process.exit(1); });
