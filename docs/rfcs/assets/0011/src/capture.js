#!/usr/bin/env node
// RFC 0011 frames, rendered from the real React Native screens in tools/preview.
// Fixtures are the preview's synthetic people; no real accounts or data are used.
//   MODE=current  today's screens (no patch)
//   MODE=mockup   proposed frames (needs the local, uncommitted mockup-ui.patch applied)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../../../../');
const OUT = path.resolve(__dirname, '..');
const preview = path.join(ROOT, 'tools/preview');
const overlay = require('./overlay');
const MODE = process.env.MODE || 'all';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rfc0011-'));
let n = 0;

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
bbox = draw.textbbox((0, 0), text, font=font)
draw.text(((im.width - (bbox[2]-bbox[0])) / 2, (bar_h - (bbox[3]-bbox[1])) / 2 - 2), text, fill=ink, font=font)
canvas = canvas.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
canvas.save(sys.argv[2], optimize=True)
`;
  const r = spawnSync('python3', ['-c', py, src, dest, text], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr || 'label failed');
  console.log('wrote', path.basename(dest));
}

async function run(name, opts, fn) {
  if (ONLY && !ONLY.includes(name)) return;
  process.chdir(preview);
  const { serve } = require(path.join(preview, 'lib/serve'));
  const { openApp } = require(path.join(preview, 'lib/browser'));
  const { flowContext } = require(path.join(preview, 'lib/flowContext'));
  const { WEB } = require(path.join(preview, 'lib/paths'));
  const { url, close } = await serve(WEB);
  const { browser, context, page, errors } = await openApp(url, { user: 'regular', reduceMotion: true, ...opts });
  const ctx = flowContext({ page, outDir: tmp, reduceMotion: true });
  page.setDefaultTimeout(20000);
  const out = async (file, tag, ov) => {
    if (ov) await page.evaluate(overlay, ov);
    else await page.evaluate(() => document.getElementById('mock-overlay')?.remove());
    await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await page.waitForTimeout(250);
    const raw = path.join(tmp, `raw-${++n}.png`);
    await page.screenshot({ path: raw });
    label(raw, path.join(OUT, `${file}.png`), tag);
  };
  try {
    await page.waitForTimeout(1800);
    await fn({ page, ctx, out });
  } finally {
    await context.close(); await browser.close(); await close();
    if (errors.length) console.log('page errors', errors.length, errors[0]);
  }
}

(async () => {
  const wantCurrent = MODE !== 'mockup';
  if (wantCurrent) {
    await run('you', {}, async ({ ctx, page, out }) => {
      await ctx.tap('You', { last: true, wait: 2000 });
      await out('current-you', 'CURRENT');
    });
    await run('friend', {}, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
      await ctx.tap('Brett', { last: true, wait: 2500 });
      await out('current-friend', 'CURRENT');
    });
    await run('summary', { user: 'empty' }, async ({ ctx, out }) => {
      await ctx.tap(/^(Start a set|Start another set)$/, { wait: 500 });
      await ctx.waitFor('End set', 30000);
      await ctx.doReps(52, 800);
      await ctx.tap('End set', { wait: 3200 });
      await out('current-summary', 'CURRENT');
    });
  }
  if (MODE !== 'current') {
    await run('m-you', {}, async ({ ctx, page, out }) => {
      await ctx.tap('You', { last: true, wait: 2000 });
      await out('mockup-you', 'MOCKUP');
    });
    await run('m-room', {}, async ({ ctx, out }) => {
      await ctx.tap('You', { last: true, wait: 2000 });
      await ctx.tap('See all', { last: true, wait: 2000 });
      await out('mockup-room', 'MOCKUP');
    });
    await run('m-friend', {}, async ({ ctx, out }) => {
      await ctx.tap('Compete', { last: true, wait: 2000 });
      await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
      await ctx.tap('Brett', { last: true, wait: 2500 });
      await out('mockup-friend', 'MOCKUP');
    });
    await run('m-empty', { user: 'empty' }, async ({ ctx, out }) => {
      await ctx.tap('You', { last: true, wait: 2000 });
      await out('mockup-you-empty', 'MOCKUP');
      await ctx.tap('See all', { last: true, wait: 2000 });
      await out('mockup-room-empty', 'MOCKUP');
    });
    await run('m-summary', { user: 'empty' }, async ({ ctx, out }) => {
      await ctx.tap(/^(Start a set|Start another set)$/, { wait: 500 });
      await ctx.waitFor('End set', 30000);
      await ctx.doReps(52, 800);
      await ctx.tap('End set', { wait: 3200 });
      await out('mockup-summary', 'MOCKUP');
    });
  }
})().catch((e) => { console.error(e); process.exit(1); });
