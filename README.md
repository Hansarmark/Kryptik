<div align="center">
  <img src="public/favicon.svg" width="80" alt="Icône Kryptik" />
  <h1><strong>Kryptik</strong></h1>

  <a href="LICENSE"><img alt="Licence Apache-2.0" src="https://img.shields.io/badge/Licence-Apache--2.0-E95420?style=flat-square&logo=apache&logoColor=white"></a>
  <a href="#traductions"><img alt="Langues : français, anglais, espagnol, espéranto" src="https://img.shields.io/badge/Langues-fr%20%7C%20en%20%7C%20es%20%7C%20eo-4A90D9?style=flat-square&logo=immersivetranslate&logoColor=white"></a>
  <a href="https://<compte>.github.io/<depot>/"><img alt="Déployé sur GitHub Pages" src="https://img.shields.io/badge/D%C3%A9ploy%C3%A9-GitHub%20Pages-24292F?style=flat-square&logo=github&logoColor=white"></a>
  <a href="https://www.openpgp.org/"><img alt="Chiffrement OpenPGP" src="https://img.shields.io/badge/Chiffrement-AES--256%20%2B%20PGP-8A5CF6?style=flat-square&logo=keybase&logoColor=white"></a>
</div>

**Cache un message secret dans une image.** Kryptik est un outil de stéganographie LSB qui fonctionne intégralement dans le navigateur : l'image et le texte ne quittent jamais la machine. Chiffrement par mot de passe (AES-256-GCM) et signature PGP optionnels. Par **Hansarmark**.

## Fonctionnalités

- **Stéganographie LSB** : chaque bit du message est rangé dans le dernier bit des canaux rouge, vert et bleu des pixels opaques. À l'œil, l'image est identique.
- **Chiffrement AES-256-GCM** par mot de passe, clé dérivée par PBKDF2-SHA-256 (600 000 itérations, recommandation OWASP 2023), sel et IV aléatoires.
- **Signature PGP** (OpenPGP.js) : le destinataire prouve que le message vient de toi avec ta clé publique. Génération de paire de clés intégrée.
- **Transparence préservée** : les images PNG transparentes gardent leur fond, aucun blanc n'est ajouté (le canal alpha n'est jamais modifié).
- **Vérification d'intégrité** : avant d'enregistrer en BMP, WebP ou TIFF, Kryptik relit le fichier encodé et vérifie que le message survit.
- **Carte des pixels modifiés** pour voir ce qui a changé.
- **Multilingue** (gettext) : français source, anglais, espagnol et espéranto fournis.
- **100 % statique et privé** : aucun serveur, aucun cookie, aucune requête réseau en dehors du chargement de la page et des fichiers de langue.
- **CSP stricte**, `referrer: no-referrer`, aucune dépendance externe à l'exécution.

## Améliorations en cours

- Téléversement de fichiers pour la section `Mots`.
- Amélioration de l'accessibilité de la page de documentation sur téléphone

## Utilisation

1. Onglet **Cacher** : choisis une image, écris ton message, ajoute si tu veux un mot de passe et/ou une signature PGP.
2. Clique **Cacher le message**, puis enregistre l'image.
3. Envoie le fichier **tel quel**, comme document ou pièce jointe — jamais comme photo (une messagerie la recompresserait et détruirait le message).
4. Le destinataire ouvre l'onglet **Révéler** et charge l'image.

Une documentation complète (longueurs, formats, limites, format technique) est sur la page `docs.html` du site.

## Test en local

Le chiffrement (Web Crypto) exige un contexte sécurisé : HTTPS ou `localhost`.

```bash
pip install polib
python3 tools/po2json.py
cd public && python3 -m http.server 8000
```

Ouvre http://localhost:8000 (pas `file://`).

## Traductions

Le français est la langue source : chaque texte français sert de clé. Voir aussi `CONTRIBUTING.md`.

1. Extraire les textes : `python3 tools/extract_pot.py` met à jour `locales/kryptik.pot`.
2. Créer une langue : copier `locales/kryptik.pot` vers `locales/<code>.po` (ex. `de.po`), renseigner l'en-tête et remplir les `msgstr` à la main ou avec [Poedit](https://poedit.net) :

   ```text
   msgid ""
   msgstr ""
   "Project-Id-Version: Kryptik\n"
   "Content-Type: text/plain; charset=UTF-8\n"
   "Language: \n"
   "X-Native-Name: \n"
   "Last-Translator: Prénom ou pseudo <email ou profil GitHub>\n"
   "Language-Team: \n"
   ```

3. Convertir : `python3 tools/po2json.py` (automatique dans la CI).
4. Un `msgstr` vide ou *fuzzy* est ignoré : le texte français s'affiche à la place. Le sélecteur de langue est toujours visible ; les langues apparaissent dès que leur `.json` est généré.

Les variables se notent `{nom}` (`{n}`, `{max}`, `{ext}`, `{id}`…) : garde-les telles quelles dans la traduction. Après une modification des textes du site, relance l'extraction puis mets à jour le `.po` (Poedit : « Mettre à jour depuis le fichier POT », ou `msgmerge -U locales/de.po locales/kryptik.pot`).

## Sécurité

- Tout se passe dans le navigateur : aucune donnée envoyée, aucun cookie. Seul le choix de langue est gardé dans le navigateur (localStorage).
- Dérivation PBKDF2-SHA-256 600 000 itérations, AES-256-GCM, sel 16 octets et IV 12 octets aléatoires par message.
- La stéganographie LSB cache le message à l'œil, pas à une analyse statistique : pour un secret important, mets toujours un mot de passe.
- **Signaler une faille** : pas d'*issue* publique, voir [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Licences

- Code : **Apache-2.0**, voir [LICENSE](LICENSE) pour plus de détails.
- [OpenPGP.js](https://openpgpjs.org) 5.11.2, **LGPL-3.0**, fourni dans `public/vendor/`.
- Police [Anta](https://fonts.google.com/specimen/Anta) : **SIL OFL 1.1**.