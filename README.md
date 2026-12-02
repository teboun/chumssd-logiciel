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

[`cars-website/index.html`](cars-website/index.html) : site vitrine d'un vendeur de voitures, en un seul fichier (ouvrir dans un navigateur ou héberger tel quel). Français, arabe (RTL) et anglais ; stock avec filtres, favoris, comparateur (3 voitures), simulateur de crédit, formulaire « vendez votre voiture » et contact WhatsApp. Le stock, le téléphone, WhatsApp et l'adresse se modifient en haut du `<script>` (`SHOP` et `CARS`) ; `photo:'photos/xxx.jpg'` sur une voiture remplace le dessin par une vraie photo.
