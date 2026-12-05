#!/usr/bin/env python3
"""Extrait les chaînes (français = langue source) vers locales/samiz.pot :
data-i18n, data-i18n-<attr>, data-i18n-html (contenu de l'élément), t("…") et N_("…").
Usage : python3 tools/extract_pot.py  (depuis la racine du dépôt)"""
import re, json, html, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
pub = root / 'public'
keys = {}
def add(s, f): keys.setdefault(s, set()).add(f)
for f in sorted(list(pub.glob('*.html')) + list((pub / 'js').glob('*.js'))):
    if f.name in ('wordlist.js', 'i18n.js'): continue
    s = f.read_text(encoding='utf-8'); n = f.relative_to(root).as_posix()
    for m in re.finditer(r'data-i18n(?:-(?:placeholder|aria-label|alt|title))?="([^"]+)"', s): add(html.unescape(m[1]), n)
    for m in re.finditer(r'<(\w+)[^>]*\sdata-i18n-html(?:="")?[^>]*>(.*?)</\1>', s, re.S): add(m[2], n)
    for m in re.finditer(r'\b(?:t|N_)\(("(?:[^"\\]|\\.)*")', s): add(json.loads(m[1]), n)
esc = lambda s: s.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n')
out = ['# Samiz — modèle de traduction (msgid = texte français)', 'msgid ""', 'msgstr ""', '"Content-Type: text/plain; charset=UTF-8\\n"', '']
for k in sorted(keys):
    out += [f'#: {" ".join(sorted(keys[k]))}', f'msgid "{esc(k)}"', 'msgstr ""', '']
(root / 'locales' / 'samiz.pot').write_text('\n'.join(out), encoding='utf-8')
print(f'{len(keys)} chaînes -> locales/samiz.pot')