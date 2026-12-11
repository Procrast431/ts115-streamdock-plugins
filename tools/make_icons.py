#!/usr/bin/env python3
"""Draws the TS115 Test plugin's icons as PNGs.

Usage: python3 tools/make_icons.py
Writes into src/com.diy.streamdock.ts115test.sdPlugin/static/.

Sizes follow the StreamDock manifest reference:
  plugin icon 128, category icon 48, action-list icons 40, key images 72
  (key images are drawn at 144 so they stay sharp on high-resolution keys).
Each small icon also gets an @2x copy, which some app versions pick up.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "com.diy.streamdock.ts115test.sdPlugin" / "static"

BG = (20, 22, 28, 255)
PANEL = (31, 35, 44, 255)
KEY = (52, 59, 74, 255)
ACCENT = (61, 220, 151, 255)
TEXT = (242, 244, 248, 255)
MUTED = (138, 147, 166, 255)

SS = 4  # supersampling factor for smooth edges

FONT_CANDIDATES = [
    ("/System/Library/Fonts/Helvetica.ttc", 1),          # macOS, bold face
    ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
    ("C:/Windows/Fonts/arialbd.ttf", 0),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 0),
]


def font(px):
    for path, index in FONT_CANDIDATES:
        if Path(path).exists():
            return ImageFont.truetype(path, px, index=index)
    return ImageFont.load_default()


def canvas(size):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img), s


def finish(img, size, name):
    out = img.resize((size, size), Image.LANCZOS)
    out.save(OUT / f"{name}.png")
    return out


def rounded_bg(d, s, color=BG, radius=0.22):
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * radius), fill=color)


def centered_text(d, s, text, px, color, dy=0.0):
    f = font(px)
    box = d.textbbox((0, 0), text, font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((s - w) / 2 - box[0], (s - h) / 2 - box[1] + s * dy), text, font=f, fill=color)


def deck_grid(d, s, margin, highlight=(1, 2)):
    """A 5 x 3 key grid, like a 15-key deck, with one key lit."""
    cols, rows = 5, 3
    gap = s * 0.035
    inner = s - 2 * margin
    cell = (inner - gap * (cols - 1)) / cols
    top = (s - (rows * cell + (rows - 1) * gap)) / 2
    for r in range(rows):
        for c in range(cols):
            x = margin + c * (cell + gap)
            y = top + r * (cell + gap)
            color = ACCENT if (r, c) == highlight else KEY
            d.rounded_rectangle([x, y, x + cell, y + cell], radius=int(cell * 0.22), fill=color)


def plugin_icon(size, name):
    img, d, s = canvas(size)
    rounded_bg(d, s)
    deck_grid(d, s, margin=s * 0.14)
    return finish(img, size, name)


def category_icon(size, name):
    img, d, s = canvas(size)
    deck_grid(d, s, margin=s * 0.04)
    return finish(img, size, name)


def counter_glyph(size, name, with_bg):
    img, d, s = canvas(size)
    if with_bg:
        rounded_bg(d, s, BG, radius=0.0)
        d.rounded_rectangle([s * 0.055, s * 0.055, s * 0.945, s * 0.945], radius=int(s * 0.08), fill=PANEL)
        centered_text(d, s, "COUNT", int(s * 0.12), MUTED, dy=-0.30)
        centered_text(d, s, "0", int(s * 0.42), TEXT, dy=0.04)
        # empty progress bar, same layout as the live key
        steps, gap = 10, s * 0.02
        bar_w, bar_y = s * 0.75, s * 0.79
        cell = (bar_w - gap * (steps - 1)) / steps
        for i in range(steps):
            x = s * 0.125 + i * (cell + gap)
            d.rectangle([x, bar_y, x + cell, bar_y + s * 0.055], fill=KEY)
    else:
        centered_text(d, s, "+1", int(s * 0.62), ACCENT, dy=0.0)
    return finish(img, size, name)


def info_glyph(size, name, with_bg):
    img, d, s = canvas(size)
    if with_bg:
        rounded_bg(d, s, BG, radius=0.0)
        d.rounded_rectangle([s * 0.055, s * 0.055, s * 0.945, s * 0.945], radius=int(s * 0.08), fill=PANEL)
        centered_text(d, s, "DEVICE", int(s * 0.12), ACCENT, dy=-0.30)
        centered_text(d, s, "INFO", int(s * 0.22), TEXT, dy=0.02)
        centered_text(d, s, "press", int(s * 0.11), MUTED, dy=0.20)
    else:
        lw = int(s * 0.09)
        d.ellipse([s * 0.1, s * 0.1, s * 0.9, s * 0.9], outline=ACCENT, width=lw)
        centered_text(d, s, "i", int(s * 0.56), ACCENT, dy=0.02)
    return finish(img, size, name)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    plugin_icon(128, "plugin-icon")
    plugin_icon(256, "plugin-icon@2x")
    category_icon(48, "category-icon")
    category_icon(96, "category-icon@2x")
    counter_glyph(40, "action-counter", False)
    counter_glyph(80, "action-counter@2x", False)
    info_glyph(40, "action-info", False)
    info_glyph(80, "action-info@2x", False)
    counter_glyph(144, "key-counter", True)
    info_glyph(144, "key-info", True)
    for p in sorted(OUT.glob("*.png")):
        with Image.open(p) as im:
            print(f"{p.name:28s} {im.size[0]}x{im.size[1]}")


if __name__ == "__main__":
    main()
