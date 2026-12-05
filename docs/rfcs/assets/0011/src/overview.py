# Builds the side-by-side pairs and the flow overview from the single frames. Run from this folder.
from PIL import Image, ImageDraw, ImageFont
import os
A = '..'
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'

def strip(names, out, captions, gap=36, pad=36, scale=0.5):
    ims = [Image.open(os.path.join(A, n)).convert('RGB') for n in names]
    ims = [im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS) for im in ims]
    cap_h = 70
    w = sum(i.width for i in ims) + gap * (len(ims) - 1) + pad * 2
    h = max(i.height for i in ims) + cap_h + pad * 2
    canvas = Image.new('RGB', (w, h), (18, 18, 20))
    d = ImageDraw.Draw(canvas)
    f = ImageFont.truetype(FONT, 26)
    x = pad
    for im, c in zip(ims, captions):
        canvas.paste(im, (x, pad + cap_h))
        d.text((x, pad + 14), c, fill=(235, 235, 245), font=f)
        x += im.width + gap
    canvas = canvas.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    canvas.save(os.path.join(A, out), optimize=True)
    print('wrote', out)

strip(['current-you.png', 'mockup-you.png'], 'pair-you.png', ['You, today (CURRENT)', 'You with Trophies (MOCKUP)'])
strip(['current-friend.png', 'mockup-friend.png'], 'pair-friend.png', ["Brett's profile, today (CURRENT)", "Brett's profile with Trophies (MOCKUP)"])
strip(['current-summary.png', 'mockup-summary.png'], 'pair-summary.png', ['Set results, today (CURRENT)', 'Set results with a new trophy (MOCKUP)'])
strip(['mockup-summary.png', 'mockup-you.png', 'mockup-room.png', 'mockup-friend.png'], 'flow-overview.png',
      ['1. Finish a set', '2. You', '3. See all', "4. A friend's profile"], scale=0.42)
