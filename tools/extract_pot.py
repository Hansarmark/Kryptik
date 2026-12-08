#!/usr/bin/env python3
"""Extrait les textes à traduire vers locales/kryptik.pot"""
import json, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
files = ["public/index.html", "public/docs.html", "public/credits.html",
         "public/js/app.js", "public/js/docs.js", "public/js/layout.js"]
pat = {".html": re.compile(r'data-i18n(?:-[a-z-]+)?="([^"]*)"'),
       ".js": re.compile(r'\b(?:t|N_)\(\s*"((?:[^"\\]|\\.)*)"')}

found = {}
for f in files:
    p = root / f
    for m in pat[p.suffix].finditer(p.read_text(encoding="utf8")):
        s = m.group(1) if p.suffix == ".html" else json.loads('"' + m.group(1) + '"')
        found.setdefault(s, f)

esc = lambda s: s.replace("\\", "\\\\").replace('"', '\\"')
out = ['msgid ""', 'msgstr ""', '"Project-Id-Version: Kryptik\\n"', '"Content-Type: text/plain; charset=UTF-8\\n"',
       '"Language: \\n"', '"X-Native-Name: \\n"', ""]
for s, f in found.items():
    out += ["#: " + f, 'msgid "%s"' % esc(s), 'msgstr ""', ""]
(root / "locales").mkdir(exist_ok=True)
(root / "locales" / "kryptik.pot").write_text("\n".join(out), encoding="utf8")
print(len(found), "textes extraits vers locales/kryptik.pot")