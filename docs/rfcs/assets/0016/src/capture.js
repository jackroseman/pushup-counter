#!/usr/bin/env node
// RFC 0016 frames, rendered from the real React Native screens in tools/preview.
// MODE=current renders today's screens. MODE=mockup renders after mockup-ui.patch is applied.
// The preview uses synthetic fixtures; Rowan and Dean (@pushyboy) are added as search results.
// No real accounts or staging data are used.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../../../../');
const OUT = path.resolve(__dirname, '..');
const preview = path.join(ROOT, 'tools/preview');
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
canvas.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(sys.argv[2], optimize=True)
`;
  const r = spawnSync('python3', ['-c', py, src, dest, text], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr || 'label failed');
  console.log('wrote', path.basename(dest));
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rfc0016-'));
let n = 0;

// search: 'ok' answers from opts.rpc, 'slow' never answers, 'fail' returns a server error.
async function run(opts, fn, search = 'ok') {
  process.chdir(preview);
  const { serve } = require(path.join(preview, 'lib/serve'));
  const { openApp } = require(path.join(preview, 'lib/browser'));
  const { flowContext } = require(path.join(preview, 'lib/flowContext'));
  const { WEB, SUPABASE_URL } = require(path.join(preview, 'lib/paths'));
  const { url, close } = await serve(WEB);
  const { browser, context, page, errors } = await openApp(url, { user: 'regular', reduceMotion: true, ...opts });
  if (search !== 'ok') {
    await context.route(`${SUPABASE_URL}/rest/v1/rpc/search_users`, async (route) => {
      if (search === 'slow') return; // leave the request pending
      await route.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ message: 'Failed to fetch' }) });
    });
  }
  const ctx = flowContext({ page, outDir: tmp, reduceMotion: true });
  page.setDefaultTimeout(20000);
  const out = async (name, text, { keepFocus = false } = {}) => {
    if (!keepFocus) await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await page.waitForTimeout(300);
    const raw = path.join(tmp, `raw-${++n}.png`);
    await page.screenshot({ path: raw });
    label(raw, path.join(OUT, `${name}.png`), text);
  };
  try {
    await page.waitForTimeout(1800);
    await fn({ page, ctx, out });
  } finally {
    await context.close(); await browser.close(); await close();
    if (errors.length) console.log('page errors', errors.length, errors[0]);
  }
}

const dean = { user_id: '99999999-9999-4999-8999-999999999999', username: 'pushyboy', display_name: 'Dean', relation: 'none' };
const toFriends = async ({ ctx }) => {
  await ctx.tap('Compete', { last: true, wait: 2000 });
  await ctx.tap('Friends', { label: true, last: true, wait: 2000 });
};
const type = async (page, text) => {
  await page.locator('input').first().fill(text);
  await page.waitForTimeout(1500);
};

(async () => {
  const tag = MODE === 'mockup' ? 'MOCKUP' : 'CURRENT';
  const pre = MODE === 'mockup' ? 'mockup' : 'current';

  await run({}, async (c) => {
    await c.ctx.tap('Compete', { last: true, wait: 2000 });
    if (MODE !== 'mockup') await c.out('current-compete', tag);
    await c.ctx.tap('Friends', { label: true, last: true, wait: 2000 });
    await c.out(`${pre}-friends`, tag);
  });
  // Today's server matches usernames only, so "dean" does not find @pushyboy.
  await run({ rpc: { search_users: () => (MODE === 'mockup' ? [dean] : []) } }, async (c) => {
    await toFriends(c);
    await type(c.page, 'dean');
    await c.out(`${pre}-search-dean`, tag);
  });
  await run({ user: 'empty' }, async (c) => {
    await toFriends(c);
    await c.out(`${pre}-empty`, tag);
  });
  if (MODE === 'mockup') {
    await run({ rpc: { search_users: () => [] } }, async (c) => {
      await toFriends(c);
      await type(c.page, 'zz');
      await c.out('mockup-no-results', tag);
    });
    await run({}, async (c) => {
      await toFriends(c);
      await type(c.page, 'dean');
      await c.out('mockup-searching', tag);
    }, 'slow');
    await run({}, async (c) => {
      await toFriends(c);
      await type(c.page, 'dean');
      await c.out('mockup-search-error', tag);
    }, 'fail');
  }
})().catch((e) => { console.error(e); process.exit(1); });
