#!/usr/bin/env python3
"""Draws the icons for the Windows app plugins listed in tools/app-plugins.json.

Usage: python3 tools/make_app_icons.py [--sheet out.png]

For each plugin, writes into src/com.diy.streamdock.<id>.sdPlugin/static/:
  plugin-icon.png (128) + @2x, category-icon.png (48) + @2x,
  action-<action>.png (40) + @2x   icon in the app's action list
  key-<action>.png (144)           default key image
Key images have a colored band with the app name at the top and a glyph in the
middle. Fixed-purpose keys (NEXT, SAVE, ...) also carry a label; keys whose text
changes (titled actions) leave the bottom free for the title.

The icons use plain letters and shapes in each app's color, not the apps' logos.
--sheet writes a contact sheet of every key image, for checking by eye.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / "tools" / "app-plugins.json").read_text(encoding="utf-8"))

BG = (20, 22, 28, 255)
PANEL = (31, 35, 44, 255)
TEXT = (242, 244, 248, 255)
SS = 4

FONT_CANDIDATES = [
    ("/System/Library/Fonts/Helvetica.ttc", 1),
    ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
    ("C:/Windows/Fonts/arialbd.ttf", 0),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 0),
]
MONO_CANDIDATES = [
    ("/System/Library/Fonts/Menlo.ttc", 1),
    ("C:/Windows/Fonts/consolab.ttf", 0),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 0),
]


def _font(cands, px):
    for path, index in cands:
        if Path(path).exists():
            return ImageFont.truetype(path, int(px), index=index)
    return ImageFont.load_default()


def font(px):
    return _font(FONT_CANDIDATES, px)


def mono(px):
    return _font(MONO_CANDIDATES, px)


def rgba(c, a=255):
    return (c[0], c[1], c[2], a)


def lighten(c, t):
    return tuple(int(v + (255 - v) * t) for v in c[:3]) + (255,)


def glyph_color(p):
    c = p["color"]
    if sum(c) < 200:  # very dark app color (Terminal): use a bright blue instead
        return (76, 194, 255, 255)
    return lighten(c, 0.25)


def text_center(d, cx, cy, text, f, fill):
    box = d.textbbox((0, 0), text, font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text((cx - w / 2 - box[0], cy - h / 2 - box[1]), text, font=f, fill=fill)


def fit_font(d, text, max_w, px, maker=font):
    while px > 6:
        f = maker(px)
        box = d.textbbox((0, 0), text, font=f)
        if box[2] - box[0] <= max_w:
            return f
        px -= 1
    return maker(px)


# ---------------------------------------------------------------- glyphs
# Each glyph is drawn in a box of edge `g` centered at (cx, cy).

def g_doc(d, cx, cy, g, col, plus=False):
    w, h, lw = g * 0.62, g * 0.8, max(2, int(g * 0.08))
    x0, y0, x1, y1 = cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2
    fold = w * 0.32
    d.line([(x0, y0), (x1 - fold, y0), (x1, y0 + fold), (x1, y1), (x0, y1), (x0, y0)], fill=col, width=lw, joint="curve")
    d.line([(x1 - fold, y0), (x1 - fold, y0 + fold), (x1, y0 + fold)], fill=col, width=lw, joint="curve")
    for i in range(3):
        yy = y0 + h * (0.45 + i * 0.16)
        d.line([(x0 + w * 0.2, yy), (x1 - w * (0.2 if i < 2 else 0.45), yy)], fill=col, width=max(2, lw // 1))
    if plus:
        r = g * 0.2
        px, py = x1 + r * 0.2, y1 - r * 0.2
        d.ellipse([px - r, py - r, px + r, py + r], fill=col)
        k = r * 0.55
        d.line([(px - k, py), (px + k, py)], fill=PANEL, width=lw)
        d.line([(px, py - k), (px, py + k)], fill=PANEL, width=lw)


def g_search(d, cx, cy, g, col):
    lw = max(2, int(g * 0.1))
    r = g * 0.26
    ox, oy = cx - g * 0.08, cy - g * 0.08
    d.ellipse([ox - r, oy - r, ox + r, oy + r], outline=col, width=lw)
    a = math.radians(45)
    d.line([(ox + r * math.cos(a), oy + r * math.sin(a)), (cx + g * 0.38, cy + g * 0.38)], fill=col, width=int(lw * 1.4))


def g_keyboard(d, cx, cy, g, col):
    w, h, lw = g * 0.95, g * 0.6, max(2, int(g * 0.06))
    x0, y0 = cx - w / 2, cy - h / 2
    d.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=int(g * 0.08), outline=col, width=lw)
    cols, rows = 6, 2
    kw = w * 0.78 / cols
    for r in range(rows):
        for c in range(cols):
            kx = x0 + w * 0.11 + c * kw
            ky = y0 + h * (0.2 + r * 0.25)
            d.rectangle([kx + kw * 0.15, ky, kx + kw * 0.85, ky + h * 0.15], fill=col)
    d.rectangle([x0 + w * 0.28, y0 + h * 0.72, x0 + w * 0.72, y0 + h * 0.84], fill=col)


def g_play(d, cx, cy, g, col):
    h = g * 0.7
    d.polygon([(cx - h * 0.4, cy - h / 2), (cx - h * 0.4, cy + h / 2), (cx + h * 0.5, cy)], fill=col)


def g_arrow(d, cx, cy, g, col, right=True):
    s = 1 if right else -1
    lw = g * 0.18
    head = g * 0.36
    tip = cx + s * g * 0.42
    base = tip - s * head
    tail = cx - s * g * 0.42
    d.rectangle([min(tail, base), cy - lw / 2, max(tail, base), cy + lw / 2], fill=col)
    d.polygon([(tip, cy), (base, cy - g * 0.34), (base, cy + g * 0.34)], fill=col)


def g_screen(d, cx, cy, g, col):
    w, h, lw = g * 0.9, g * 0.58, max(2, int(g * 0.07))
    x0, y0 = cx - w / 2, cy - h / 2 - g * 0.06
    d.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=int(g * 0.05), outline=col, width=lw)
    d.rectangle([x0 + lw * 1.6, y0 + lw * 1.6, x0 + w - lw * 1.6, y0 + h - lw * 1.6], fill=(0, 0, 0, 255))
    d.line([(cx, y0 + h), (cx, y0 + h + g * 0.14)], fill=col, width=lw)
    d.line([(cx - g * 0.2, y0 + h + g * 0.16), (cx + g * 0.2, y0 + h + g * 0.16)], fill=col, width=lw)


def g_stop(d, cx, cy, g, col):
    e = g * 0.56
    d.rounded_rectangle([cx - e / 2, cy - e / 2, cx + e / 2, cy + e / 2], radius=int(g * 0.08), fill=col)


def g_counter(d, cx, cy, g, col):
    text_center(d, cx, cy, "3/12", fit_font(d, "3/12", g * 1.1, int(g * 0.5)), col)


def g_bolt(d, cx, cy, g, col):
    pts = [(0.12, -0.5), (-0.28, 0.06), (-0.02, 0.06), (-0.14, 0.5), (0.3, -0.08), (0.04, -0.08), (0.16, -0.5)]
    d.polygon([(cx + x * g, cy + y * g) for x, y in pts], fill=col)


def g_cycle(d, cx, cy, g, col):
    lw = max(2, int(g * 0.1))
    r = g * 0.34
    d.arc([cx - r, cy - r, cx + r, cy + r], start=40, end=330, fill=col, width=lw)
    a = math.radians(330)
    ex, ey = cx + r * math.cos(a), cy + r * math.sin(a)
    hs = g * 0.17
    d.polygon([(ex + hs, ey + hs * 0.1), (ex - hs * 0.5, ey - hs * 0.9), (ex - hs * 0.4, ey + hs * 0.9)], fill=col)


def g_floppy(d, cx, cy, g, col):
    e, lw = g * 0.76, max(2, int(g * 0.07))
    x0, y0 = cx - e / 2, cy - e / 2
    d.polygon([(x0, y0), (x0 + e * 0.82, y0), (x0 + e, y0 + e * 0.18), (x0 + e, y0 + e), (x0, y0 + e)], fill=col)
    d.rectangle([x0 + e * 0.2, y0 + e * 0.06, x0 + e * 0.68, y0 + e * 0.32], fill=PANEL)
    d.rectangle([x0 + e * 0.52, y0 + e * 0.1, x0 + e * 0.62, y0 + e * 0.28], fill=col)
    d.rectangle([x0 + e * 0.16, y0 + e * 0.52, x0 + e * 0.84, y0 + e * 0.92], fill=PANEL)


def g_tabs(d, cx, cy, g, col):
    w, h, lw = g * 0.9, g * 0.52, max(2, int(g * 0.06))
    x0, y0 = cx - w / 2, cy - h / 2 - g * 0.12
    d.rectangle([x0, y0, x0 + w, y0 + h], outline=col, width=lw)
    for i in (1, 2):
        d.line([(x0 + w * i / 3, y0), (x0 + w * i / 3, y0 + h)], fill=col, width=lw)
        d.line([(x0, y0 + h * i / 3), (x0 + w, y0 + h * i / 3)], fill=col, width=lw)
    ty = y0 + h + g * 0.06
    d.rectangle([x0, ty, x0 + w * 0.3, ty + g * 0.16], fill=col)
    d.rectangle([x0 + w * 0.35, ty, x0 + w * 0.65, ty + g * 0.16], outline=col, width=lw)
    d.rectangle([x0 + w * 0.7, ty, x0 + w, ty + g * 0.16], outline=col, width=lw)


def g_clock(d, cx, cy, g, col):
    lw = max(2, int(g * 0.08))
    r = g * 0.4
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=col, width=lw)
    d.line([(cx, cy), (cx, cy - r * 0.62)], fill=col, width=lw)
    d.line([(cx, cy), (cx + r * 0.5, cy + r * 0.12)], fill=col, width=lw)


def g_folder(d, cx, cy, g, col):
    w, h = g * 0.9, g * 0.64
    x0, y0 = cx - w / 2, cy - h / 2
    d.polygon([(x0, y0), (x0 + w * 0.38, y0), (x0 + w * 0.48, y0 + h * 0.14), (x0 + w, y0 + h * 0.14),
               (x0 + w, y0 + h), (x0, y0 + h)], fill=col)
    d.line([(x0, y0 + h * 0.3), (x0 + w, y0 + h * 0.3)], fill=PANEL, width=max(2, int(g * 0.05)))


def g_palette(d, cx, cy, g, col):
    w, h, lw = g * 0.96, g * 0.4, max(2, int(g * 0.07))
    x0, y0 = cx - w / 2, cy - h / 2
    d.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=int(g * 0.08), outline=col, width=lw)
    f = mono(int(h * 0.75))
    text_center(d, x0 + w * 0.2, cy, ">", f, col)
    d.line([(x0 + w * 0.38, cy), (x0 + w * 0.82, cy)], fill=col, width=lw)


def g_prompt(d, cx, cy, g, col):
    w, h, lw = g * 0.96, g * 0.72, max(2, int(g * 0.06))
    x0, y0 = cx - w / 2, cy - h / 2
    d.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=int(g * 0.08), outline=col, width=lw)
    d.line([(x0, y0 + h * 0.2), (x0 + w, y0 + h * 0.2)], fill=col, width=lw)
    text_center(d, cx, y0 + h * 0.6, ">_", mono(int(h * 0.5)), col)


def g_gear(d, cx, cy, g, col):
    r_out, r_in = g * 0.42, g * 0.3
    pts = []
    teeth = 8
    for i in range(teeth * 2):
        a0 = math.pi * 2 * i / (teeth * 2)
        r = r_out if i % 2 == 0 else r_in
        for k in (-0.5, 0.5):
            a = a0 + k * math.pi * 2 / (teeth * 2) * 0.9
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    d.polygon(pts, fill=col)
    h = g * 0.13
    d.ellipse([cx - h, cy - h, cx + h, cy + h], fill=PANEL)


GLYPHS = {
    "doc": g_doc, "docplus": lambda d, cx, cy, g, c: g_doc(d, cx, cy, g, c, plus=True), "search": g_search,
    "keyboard": g_keyboard, "play": g_play, "right": g_arrow, "left": lambda d, cx, cy, g, c: g_arrow(d, cx, cy, g, c, right=False),
    "screen": g_screen, "stop": g_stop, "counter": g_counter, "bolt": g_bolt, "cycle": g_cycle, "floppy": g_floppy,
    "tabs": g_tabs, "clock": g_clock, "folder": g_folder, "palette": g_palette, "prompt": g_prompt, "gear": g_gear,
}


# ---------------------------------------------------------------- images

def save(img, size, path):
    out = img.resize((size, size), Image.LANCZOS)
    out.save(path)
    return out


def key_image(p, a, path):
    s = 144 * SS
    img = Image.new("RGBA", (s, s), BG)
    d = ImageDraw.Draw(img)
    m = s * 0.055
    d.rounded_rectangle([m, m, s - m, s - m], radius=int(s * 0.08), fill=PANEL)
    band_h = s * 0.2
    d.rounded_rectangle([m, m, s - m, m + band_h], radius=int(s * 0.08), fill=rgba(p["color"]))
    d.rectangle([m, m + band_h * 0.5, s - m, m + band_h], fill=rgba(p["color"]))
    text_center(d, s / 2, m + band_h / 2, p["band"], fit_font(d, p["band"], s * 0.8, int(s * 0.11)), TEXT)
    col = glyph_color(p)
    label = a.get("label")
    if label:
        GLYPHS[a["glyph"]](d, s / 2, s * 0.5, s * 0.36, col)
        text_center(d, s / 2, s * 0.8, label, fit_font(d, label, s * 0.8, int(s * 0.15)), TEXT)
    elif a.get("userTitle") is False:
        # two lines of live status text (slide 3/12 + timer, RUN 0:12): small glyph up top
        GLYPHS[a["glyph"]](d, s / 2, s * 0.4, s * 0.24, col)
    else:
        # titled: bottom left free for the title text
        GLYPHS[a["glyph"]](d, s / 2, s * 0.49, s * 0.38, col)
    return save(img, 144, path)


def action_icon(p, a, size, path):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    GLYPHS[a["glyph"]](d, s / 2, s / 2, s * 0.86, glyph_color(p))
    return save(img, size, path)


def badge_icon(p, size, path):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=rgba(p["color"]))
    badge = p["badge"]
    maker = mono if badge in ("</>", ">_") else font
    text_center(d, s / 2, s / 2, badge, fit_font(d, badge, s * 0.78, int(s * 0.55), maker), TEXT)
    return save(img, size, path)


def main():
    sheet_out = None
    if "--sheet" in sys.argv:
        sheet_out = Path(sys.argv[sys.argv.index("--sheet") + 1])
    rows = []
    for p in SPEC["plugins"]:
        out = ROOT / "src" / f"com.diy.streamdock.{p['id']}.sdPlugin" / "static"
        out.mkdir(parents=True, exist_ok=True)
        badge_icon(p, 128, out / "plugin-icon.png")
        badge_icon(p, 256, out / "plugin-icon@2x.png")
        badge_icon(p, 48, out / "category-icon.png")
        badge_icon(p, 96, out / "category-icon@2x.png")
        row = [badge_icon(p, 128, out / "plugin-icon.png").resize((144, 144))]
        for a in p["actions"]:
            action_icon(p, a, 40, out / f"action-{a['id']}.png")
            action_icon(p, a, 80, out / f"action-{a['id']}@2x.png")
            row.append(key_image(p, a, out / f"key-{a['id']}.png"))
        rows.append(row)
        print(f"{p['id']:12s} {len(p['actions'])} actions -> {out.relative_to(ROOT)}")

    if sheet_out:
        cell, gap = 144, 10
        cols = max(len(r) for r in rows)
        sheet = Image.new("RGBA", (cols * (cell + gap) + gap, len(rows) * (cell + gap) + gap), (10, 10, 12, 255))
        for r, row in enumerate(rows):
            for c, im in enumerate(row):
                sheet.paste(im, (gap + c * (cell + gap), gap + r * (cell + gap)), im)
        sheet.save(sheet_out)
        print("contact sheet:", sheet_out)


if __name__ == "__main__":
    main()
