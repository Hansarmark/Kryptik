#!/usr/bin/env python3
"""Génère les icônes PWA (public/icons/) à partir de public/favicon.svg.
Nécessite : pip install cairosvg pillow

- icon-192.png, icon-512.png : favicon tel quel, sur fond --bg (#0a0a0a).
- maskable-512.png : le logo est réduit à l'intérieur de la « safe zone » (40 % de
  marge) exigée par la spec « maskable icon », pour ne pas être rogné par les OS qui
  appliquent une forme (cercle, carré arrondi...) à l'icône.

Usage : python3 tools/make_icons.py"""
import io
import pathlib

import cairosvg
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
svg = root / "public" / "favicon.svg"
out = root / "public" / "icons"
out.mkdir(parents=True, exist_ok=True)
BG = (10, 10, 10, 255)  # --bg: #0a0a0a


def render(size):
    png_bytes = cairosvg.svg2png(url=str(svg), output_width=size, output_height=size)
    return Image.open(io.BytesIO(png_bytes)).convert("RGBA")


def flatten(img, size):
    canvas = Image.new("RGBA", (size, size), BG)
    canvas.alpha_composite(img)
    return canvas.convert("RGB")


if not svg.exists():
    raise SystemExit(f"Introuvable : {svg} (place ton favicon.svg dans public/ avant de lancer ce script)")

flatten(render(192), 192).save(out / "icon-192.png")
flatten(render(512), 512).save(out / "icon-512.png")

# Icône « maskable » : logo réduit à 60 % au centre d'un canevas plein, pour rester
# lisible une fois découpé par la forme de l'OS.
inner = int(512 * 0.6)
logo = render(inner)
maskable = Image.new("RGBA", (512, 512), BG)
maskable.alpha_composite(logo, ((512 - inner) // 2, (512 - inner) // 2))
maskable.convert("RGB").save(out / "maskable-512.png")

print(f"Icônes écrites dans {out}")