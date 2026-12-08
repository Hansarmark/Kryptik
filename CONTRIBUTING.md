# Contribuer

- Aucune dépendance de build : HTML/CSS/JS purs, OpenPGP.js dans `public/vendor/`.
- Toute chaîne visible passe par `data-i18n`, `data-i18n-html`, `t("…")` ou `N_("…")` (texte français comme clé). Ne jamais écrire de texte en dur. Après modification des textes : `python3 tools/extract_pot.py --update` puis `python3 tools/po2json.py`.
- Pas de style inline ni de script inline (CSP stricte).
- Changement de crypto : décrivez comment vous l'avez testé (génération, chiffrement, déchiffrement, import/export).
- Licence des contributions : Apache-2.0.