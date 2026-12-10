#!/usr/bin/env python3
"""Rebuild the logo files and icons from the two traced logo drawings.

Run only when the logo changes:  python3 tools/make_brand.py
Needs Pillow and cairosvg (pip install pillow cairosvg). The site build itself needs neither.

Inputs  (src/assets/img): logo-mark.svg (the truck), logo-full.svg (truck and name). Both are
        single-path tracings of ILC's black and white logo, filled with currentColor.
Outputs (src/assets/img): logo-mark-white.svg, logo-full-white.svg, logo-512.png, favicon.svg,
        favicon.ico, apple-touch-icon.png, icon-192.png, icon-512.png
"""
import io
import os
import re

import cairosvg
from PIL import Image

IMG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "assets", "img")
INK = "#0F1C33"


def read(name):
    return open(os.path.join(IMG, name), encoding="utf-8").read()


def write(name, text):
    open(os.path.join(IMG, name), "w", encoding="utf-8").write(text)


def png(svg, width, bg=None):
    data = cairosvg.svg2png(bytestring=svg.encode(), output_width=width, background_color=bg)
    return Image.open(io.BytesIO(data)).convert("RGBA")


def parts(svg):
    vb = [float(x) for x in re.search(r'viewBox="([^"]+)"', svg).group(1).split()]
    d = re.search(r' d="([^"]+)"', svg).group(1)
    return vb[2], vb[3], d


def square_icon(size, mark_svg, radius_frac=0.18, pad_frac=0.11):
    """Navy tile with the white truck, as a PNG."""
    w, h, d = parts(mark_svg)
    inner = 100 - 2 * 100 * pad_frac
    scale = inner / w
    ty = (100 - h * scale) / 2
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
           '<rect width="100" height="100" rx="%.1f" fill="%s"/>'
           '<g transform="translate(%.2f %.2f) scale(%.5f)"><path fill="#fff" fill-rule="evenodd" d="%s"/></g></svg>'
           % (100 * radius_frac, INK, 100 * pad_frac, ty, scale, d))
    return svg, png(svg, size)


def main():
    mark, full = read("logo-mark.svg"), read("logo-full.svg")
    write("logo-mark-white.svg", mark.replace("currentColor", "#fff"))
    write("logo-full-white.svg", full.replace("currentColor", "#fff"))

    # 512 px logo on white, for search engines (Organization.logo)
    tile = Image.new("RGBA", (512, 512), "white")
    lock = png(full.replace("currentColor", "#000"), 440)
    tile.alpha_composite(lock, ((512 - lock.width) // 2, (512 - lock.height) // 2))
    tile.convert("RGB").save(os.path.join(IMG, "logo-512.png"), optimize=True)

    fav_svg, _ = square_icon(64, mark, pad_frac=0.06)
    write("favicon.svg", fav_svg)
    for name, size, radius in (("apple-touch-icon.png", 180, 0.0), ("icon-192.png", 192, 0.18), ("icon-512.png", 512, 0.18)):
        _, im = square_icon(size, mark, radius_frac=radius)
        im.save(os.path.join(IMG, name), optimize=True)
    # .ico with 16, 32 and 48 px; tighter padding so the truck holds up when small
    _, big = square_icon(256, mark, radius_frac=0.16, pad_frac=0.07)
    big.save(os.path.join(IMG, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
    print("brand files written to", os.path.normpath(IMG))


if __name__ == "__main__":
    main()
