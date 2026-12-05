#!/usr/bin/env python3
"""Convertit locales/*.po en public/locales/<code>.json et public/locales/languages.json.
Les entrées vides ou « fuzzy » sont ignorées : le texte français s'affiche à la place.
Dépendance : pip install polib"""
import json, pathlib
import polib

root = pathlib.Path(__file__).resolve().parent.parent
out = root / "public" / "locales"
out.mkdir(parents=True, exist_ok=True)
langs = {}
for f in sorted((root / "locales").glob("*.po")):
    po = polib.pofile(str(f))
    data = {e.msgid: e.msgstr for e in po if e.msgstr and not e.obsolete and "fuzzy" not in e.flags}
    if not data:
        continue
    (out / (f.stem + ".json")).write_text(json.dumps(data, ensure_ascii=False), encoding="utf8")
    langs[f.stem] = po.metadata.get("X-Native-Name") or f.stem
(out / "languages.json").write_text(json.dumps(langs, ensure_ascii=False), encoding="utf8")
print("Langues :", ", ".join(langs) or "aucune (le site reste en français)")