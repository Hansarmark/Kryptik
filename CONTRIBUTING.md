# Contribuer à Kryptik

Merci de ton intérêt ! Kryptik est un site 100 % statique : HTML, CSS et
JavaScript vanilla, sans dépendance de build.

## Signaler un bug ou proposer une idée

1. Ouvre une *issue* sur le dépôt GitHub.
2. Décris ce que tu as fait, ce que tu attendais, ce qui s'est passé.
3. Précise ton navigateur et son système (ex. : Firefox 140, Debian 13, le plus précis possible).

## Préparer ton environnement

```
git clone <ton-fork>
cd kryptik
pip install polib
python3 tools/po2json.py
cd public && python3 -m http.server 8000
```

Ouvre http://localhost:8000. Le chiffrement (Web Crypto) exige un contexte sécurisé : localhost convient, `file://` non.

## Règles du projet

- **Pas de nouvelle dépendance** côté navigateur, sauf discussion préalable.
- **Rien qui envoie des données** : aucune requête réseau en dehors du chargement des fichiers de langue (`locales/*.json`) et de la page elle-même.
- Les textes visibles passent par `data-i18n` (HTML) ou `t("…")` / `N_("…")` (JavaScript) : jamais de texte en dur ailleurs.
- Garde le style du code existant (un fichier par rôle, pas de framework).
- Teste tes changements : cacher puis révéler un message, avec et sans mot de passe, sur une image avec et sans transparence, et enregistre en PNG et BMP.

## Format des commits et pull requests

- Un sujet par commit, message en français ou en anglais, au choix.
- Une pull request = une fonctionnalité ou un correctif.
- Mets à jour `locales/kryptik.pot` si tu ajoutes ou modifies un texte : `python3 tools/extract_pot.py`.

## Ajouter ou améliorer une traduction

1. Copie `locales/kryptik.pot` vers `locales/<code>.po` (ex. : `de.po`).
2. Renseigne les en-têtes `"Language: de\n"` et `"X-Native-Name: Deutsch\n"` (le nom affiché dans le sélecteur de langue).
3. Traduis les `msgstr`, à la main ou avec [Poedit](https://poedit.net). Un `msgstr` vide ou marqué *fuzzy* est ignoré : le texte français s'affiche.
4. `python3 tools/po2json.py` (la CI le fait toute seule) puis vérifie dans le navigateur : le sélecteur de langue apparaît dès qu'une langue est prête.
5. Les variables se notent `{nom}` (`{n}`, `{max}`, `{ext}`, `{id}`…) : garde-les telles quelles dans la traduction.

## Signaler une faille de sécurité

Ne créé pas d'*issue* publique. Écris directement au mainteneur du dépôt Github avec une description et, si possible, une preuve de concept.