#!/usr/bin/env python3
"""Builds ../flow-overview.png from the five flow frames. Run from this folder."""
from PIL import Image, ImageDraw, ImageFont
names = ['mockup-friend-menu', 'mockup-report-reasons', 'mockup-report-sent', 'mockup-block-confirm', 'after-block-friends']
caps = ['1. Open the menu', '2. Pick a reason', '3. Report sent', '4. Block (optional)', "5. Blocked list (today's screen)"]
w = 420
ims = [Image.open('../' + n + '.png') for n in names]
h = int(ims[0].height * w / ims[0].width)
f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 24)
cap = 48
c = Image.new('RGB', (len(ims) * (w + 14) + 14, h + cap + 14), (24, 24, 24))
d = ImageDraw.Draw(c)
for i, (im, t) in enumerate(zip(ims, caps)):
    x = 14 + i * (w + 14)
    d.text((x + 8, 10), t, fill=(255, 255, 255), font=f)
    c.paste(im.resize((w, h)), (x, cap))
c.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save('../flow-overview.png', optimize=True)
