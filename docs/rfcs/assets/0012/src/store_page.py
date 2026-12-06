#!/usr/bin/env python3
"""Simple MOCKUP of the TestFlight or App Store page the Update button opens.

These are schematic destination frames, not screenshots of Apple's apps.
Size matches the preview captures: 402 x 874 pt at 3x, plus the 54 px MOCKUP bar.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 1206, 2622
BAR_H = 54
INTER = "/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf"
DEJAVU = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
ICON = Path(__file__).resolve().parents[5] / "assets" / "icon.png"


def font(size, weight):
    f = ImageFont.truetype(INTER, size)
    try:
        f.set_variation_by_axes([14, weight])
    except Exception:
        pass
    return f


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return m


def compose(store, subtitle):
    im = Image.new("RGB", (W, H), (0, 0, 0))
    d = ImageDraw.Draw(im)
    title_f = font(51, 600)
    name_f = font(66, 600)
    sub_f = font(45, 400)
    btn_f = font(51, 600)

    # Store name, like a navigation title. Simple, not a copy of Apple's chrome.
    tw = d.textbbox((0, 0), store, font=title_f)
    d.text(((W - (tw[2] - tw[0])) / 2, 180), store, font=title_f, fill=(255, 255, 255))

    # App icon in a rounded square so the black mark reads on the black screen.
    icon_size = 360
    icon = Image.open(ICON).convert("RGB").resize((icon_size, icon_size), Image.Resampling.LANCZOS)
    card = Image.new("RGB", (icon_size, icon_size), (28, 28, 30))
    card.paste(icon, (0, 0))
    radius = int(icon_size * 0.223)
    mask = rounded_mask((icon_size, icon_size), radius)
    ix = (W - icon_size) // 2
    iy = 420
    im.paste(card, (ix, iy), mask)
    # Hairline so the icon tile has an edge.
    d.rounded_rectangle(
        (ix, iy, ix + icon_size - 1, iy + icon_size - 1),
        radius=radius,
        outline=(58, 58, 60),
        width=3,
    )

    name = "Rep Royale"
    nw = d.textbbox((0, 0), name, font=name_f)
    d.text(((W - (nw[2] - nw[0])) / 2, iy + icon_size + 72), name, font=name_f, fill=(255, 255, 255))
    sw = d.textbbox((0, 0), subtitle, font=sub_f)
    d.text(((W - (sw[2] - sw[0])) / 2, iy + icon_size + 72 + 90), subtitle, font=sub_f, fill=(142, 142, 147))

    # Single Update button. Blue iOS action color, not Apple's store layout.
    bw, bh = 840, 150
    bx, by = (W - bw) // 2, iy + icon_size + 72 + 90 + 160
    d.rounded_rectangle((bx, by, bx + bw, by + bh), radius=42, fill=(10, 132, 255))
    label = "Update"
    lw = d.textbbox((0, 0), label, font=btn_f)
    d.text(
        (bx + (bw - (lw[2] - lw[0])) / 2, by + (bh - (lw[3] - lw[1])) / 2 - 4),
        label,
        font=btn_f,
        fill=(255, 255, 255),
    )
    return im


def add_bar(im, label="MOCKUP"):
    bar = (255, 214, 10)
    ink = (0, 0, 0)
    canvas = Image.new("RGB", (im.width, im.height + BAR_H), bar)
    canvas.paste(im, (0, BAR_H))
    draw = ImageDraw.Draw(canvas)
    f = ImageFont.truetype(DEJAVU, 28)
    bbox = draw.textbbox((0, 0), label, font=f)
    draw.text(((im.width - (bbox[2] - bbox[0])) / 2, (BAR_H - (bbox[3] - bbox[1])) / 2 - 2), label, fill=ink, font=f)
    return canvas


def main():
    dest, store, subtitle = sys.argv[1], sys.argv[2], sys.argv[3]
    im = add_bar(compose(store, subtitle))
    im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(dest, optimize=True)


if __name__ == "__main__":
    main()
