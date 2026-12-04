# Optics

Offline store and stock management for an optician shop in Algeria.
Desktop app for Windows and macOS. All data stays on the shop computer.
French and Arabic (right-to-left).

## Run it

```bash
npm install
npm run dev        # development, with hot reload
```

Development data goes in `.dev-data/` inside this folder, so it never mixes
with a real shop's data. Set `OPTICS_DATA_DIR=/some/folder` to use another
folder.

## Checks

```bash
npm run check      # types, lint, unit tests, build
npm run e2e        # drives the built app end to end, screenshots in e2e-screens/
```

## How it is built

| Folder | What lives there |
|---|---|
| `src/core/` | Business rules: database, logins, permissions, legal values, backups. Plain TypeScript, no Electron and no React, fully unit-tested. |
| `src/main/` | Electron main process: opens the database, holds the signed-in session, checks every request, schedules backups. |
| `src/preload/` | The only bridge to the screens: one `invoke()` function limited to the channels in `src/shared/channels.ts`. |
| `src/shared/` | Types and the channel contract shared by both sides. |
| `src/renderer/` | The screens (React + Mantine), translations in `src/renderer/src/i18n/`. |

- **Database:** SQLite through Node's built-in `node:sqlite`, so there is no
  native module to rebuild. Schema changes are numbered migrations in
  `src/core/db/schema/`, applied at startup. Never edit one that has shipped.
- **Security:** the screens have no Node.js access (`contextIsolation`,
  `sandbox`). Every permission is checked in the main process; the screens
  only hide what a user can't do. Passwords are hashed with scrypt.
- **Audit log:** append-only. Database triggers reject any update or delete.
- **Legal values** (VAT, stamp duty, CNAS tariffs…) are **never** written in
  the code. The owner enters each value from an official source, by date.
  Only verified values can be used in calculations
  (`getEffectiveLegalValue`), and documents will store the version they used.
- **Backups:** a verified copy every day, when the app closes, and on demand.
  An optional second folder (USB key, Google Drive, OneDrive) gets a copy
  too. Restoring makes a safety copy of the current data first.

See [docs/ROADMAP.md](docs/ROADMAP.md) for the phases.

## Chumssd Gestion (version web)

`gestion-web/index.html` : logiciel de caisse, stock, commandes atelier, factures, clients, fournisseurs, dépenses et rapports. Il enregistre ses données dans le stockage des artefacts Claude (`window.claude`), donc il fonctionne ouvert depuis claude.ai.

## Chumssd Gestion — application Mac, Windows et téléphone

[`chumssd-gestion/`](chumssd-gestion/README.md) : le même logiciel (caisse, ventes, factures, stock, clients, achats, dépenses, rapports), en application de bureau **Mac** et **Windows** et en application web pour **téléphone**. Les données sont en ligne (Supabase) et partagées en temps réel entre tous les appareils, avec un compte **administrateur** et des comptes **employés** (sans accès aux bénéfices, dépenses, achats, rapports ni réglages). Installateurs fabriqués par GitHub Actions à chaque modification sur `main`, publiés dans la Release `gestion-v<version>`. Voir [chumssd-gestion/README.md](chumssd-gestion/README.md).

## Bladi Auto — site de vente de voitures

[`cars-website/`](cars-website/) : site d'un vendeur de voitures (thème Espagne, rouge et or). Français, arabe (RTL) et anglais.

En ligne : **https://bladi-auto.netlify.app** (espace vendeur : https://bladi-auto.netlify.app/admin.html). Projet Netlify `bladi-auto`, déployé en envoyant le dossier `cars-website/` (`netlify.toml` : publication du dossier tel quel).

- `index.html` : le site public (stock avec filtres, favoris, comparateur, galerie photos, simulateur de crédit, « vendez votre voiture », contact WhatsApp). Il lit le stock et les infos du garage dans Supabase (projet `bladi-auto`) ; si la base est injoignable, il affiche des voitures d'exemple avec un avertissement.
- `admin.html` : l'espace vendeur. Connexion par e-mail et mot de passe ; ajouter, modifier, supprimer une voiture, cocher En ligne / Réservée / Vendue, envoyer des photos (réduites automatiquement), modifier téléphone, WhatsApp, adresse et horaires.
- Première connexion : créer le compte dans `admin.html`, confirmer l'e-mail, se connecter, puis entrer le **code d'installation** (une seule fois). Seul ce compte peut ensuite modifier le site.
- `car-art.js` : les dessins de voitures (affichés quand une voiture n'a pas de photo).
- `supabase/schema.sql` : tables, règles d'accès et stockage des photos.

Les trois fichiers HTML/JS s'hébergent tels quels (Netlify, GitHub Pages…) ou s'ouvrent directement depuis le disque.
