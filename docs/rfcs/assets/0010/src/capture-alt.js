#!/usr/bin/env node
// Alternative B (report form sheet). Needs alt-form-sheet.py applied and the preview rebuilt.
const path = require('path');
const ROOT = path.resolve(__dirname, '../../../../../');
const preview = path.join(ROOT, 'tools/preview');
process.chdir(preview);
const fs = require('fs'), os = require('os');
const { spawnSync } = require('child_process');
(async () => {
  const { serve } = require(path.join(preview, 'lib/serve'));
  const { openApp } = require(path.join(preview, 'lib/browser'));
  const { flowContext } = require(path.join(preview, 'lib/flowContext'));
  const { WEB } = require(path.join(preview, 'lib/paths'));
  const { url, close } = await serve(WEB);
  const { browser, context, page } = await openApp(url, { user: 'regular', reduceMotion: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rfc0010alt-'));
  const ctx = flowContext({ page, outDir: tmp, reduceMotion: true });
  await page.waitForTimeout(1800);
  await ctx.tap('Compete', { last: true, wait: 2000 });
  await ctx.tap('How the league works', { label: true, last: true, wait: 2000 });
  const raw = await ctx.shot('alt');
  // Reuse the labeller from capture.js by shelling to a tiny inline script.
  const out = path.resolve(__dirname, '..', 'mockup-alt-form-sheet.png');
  spawnSync('python3', ['-c', `
from PIL import Image, ImageDraw, ImageFont
import sys
im = Image.open(sys.argv[1]).convert('RGB'); bar_h = 54
c = Image.new('RGB', (im.width, im.height + bar_h), (255, 214, 10)); c.paste(im, (0, bar_h))
d = ImageDraw.Draw(c); f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 28)
b = d.textbbox((0, 0), 'MOCKUP', font=f); d.text(((im.width-(b[2]-b[0]))/2, (bar_h-(b[3]-b[1]))/2-2), 'MOCKUP', fill=(0,0,0), font=f)
c.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(sys.argv[2], optimize=True)
`, raw, out], { stdio: 'inherit' });
  await context.close(); await browser.close(); await close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('wrote', out);
})().catch((e) => { console.error(e); process.exit(1); });
