# Chumssd Gestion

Logiciel de gestion pour la boutique d’optique **Chumssd Optics** : caisse, ventes, factures, stock, achats, clients, fournisseurs, dépenses et rapports.

- **Mac** (Apple Silicon et Intel) et **Windows** : application de bureau.
- **Téléphone** (iPhone, Android) : la même application, installée depuis le navigateur.
- **Administrateur** et **employés** : chacun a son compte. Les données sont partagées en temps réel entre tous les appareils.

## Télécharger et installer

Les fichiers d’installation sont dans l’onglet **Releases** du dépôt GitHub (ou dans **Actions** → dernier « Build Chumssd Gestion » → *Artifacts*).

| Ordinateur | Fichier |
|---|---|
| Mac M1, M2, M3, M4 (Apple Silicon) | `Chumssd-Gestion-x.y.z-mac-arm64.dmg` |
| Mac Intel | `Chumssd-Gestion-x.y.z-mac-x64.dmg` |
| Windows 10 / 11 | `Chumssd-Gestion-x.y.z-windows-setup.exe` |

**Mac** : ouvrez le `.dmg` et glissez *Chumssd Gestion* dans *Applications*. Au premier lancement, macOS affiche « impossible de vérifier le développeur » (l’application n’a pas de certificat Apple payant). Ouvrez **Réglages Système → Confidentialité et sécurité**, puis cliquez **Ouvrir quand même**. À faire une seule fois.

**Windows** : lancez le fichier `.exe`. Si Windows affiche « Windows a protégé votre ordinateur », cliquez **Informations complémentaires → Exécuter quand même**.

## Premier démarrage

1. Le premier lancement affiche **Première utilisation** : créez le compte **administrateur** (le gérant). Il faut le **code d’installation**, connu du gérant seulement : sans lui, personne ne peut créer ce compte.
2. Dans **Réglages**, remplissez les informations de la boutique (adresse, RC, NIF, NIS, logo, conditions de garantie). Elles apparaissent sur les factures.
3. Dans **Réglages → Employés et accès**, créez un compte pour chaque employé (e-mail + mot de passe) et donnez-leur ces identifiants.

### Ce que voit chaque rôle

| | Administrateur | Employé |
|---|:-:|:-:|
| Caisse, ventes, factures, tickets | ✔ | ✔ |
| Stock, clients, ordonnances | ✔ | ✔ |
| Bénéfices, prix d’achat, marges | ✔ | — |
| Annuler une vente, supprimer | ✔ | — |
| Achats, fournisseurs, dépenses, rapports | ✔ | — |
| Réglages, comptes des employés | ✔ | — |

Ces règles sont appliquées par la base de données elle-même, pas seulement par l’écran.

Mot de passe oublié : l’administrateur le change dans **Réglages → Employés et accès**. Un compte peut aussi y être désactivé (l’accès est bloqué tout de suite) ou supprimé.

## Reprendre les données de l’ancienne version (claude.ai)

1. Dans l’ancienne version sur claude.ai : **Réglages → Sauvegarde → Télécharger la sauvegarde**.
2. Dans la nouvelle application, connecté en administrateur : **Réglages → Sauvegarde → Restaurer…** et choisissez le fichier.

## Sur téléphone

La même application tourne dans le navigateur du téléphone, à condition que le dossier `chumssd-gestion/web/` soit publié en ligne (Netlify, Vercel, GitHub Pages…). Ensuite :
- **iPhone** : ouvrez le lien dans Safari → bouton Partager → **Sur l’écran d’accueil**.
- **Android** : ouvrez le lien dans Chrome → menu ⋮ → **Installer l’application**.

## Structure du projet

Tout se trouve dans le dossier `chumssd-gestion/` du dépôt.

```
web/          L’application (HTML/JS, aucune compilation)
  index.html    Écrans : tableau de bord, caisse, ventes, stock, factures…
  app/          Connexion à la base (comptes, rôles, temps réel), configuration
  vendor/       Bibliothèques incluses (Supabase, html2canvas, jsPDF)
desktop/      Application de bureau Electron (fenêtre, enregistrement des fichiers)
build/        Icône et signature macOS
supabase/     Schéma de la base et fonction de gestion des comptes
```

La fabrication automatique des installateurs Mac et Windows est dans `.github/workflows/chumssd-gestion.yml` (à la racine du dépôt).

Base de données : projet Supabase `chumssd-gestion` (`xxwvftgueiksrlqpjgze`, région Paris). La clé dans `web/app/config.js` est la clé publique « anon » : la sécurité repose sur les règles d’accès (RLS) de `supabase/migrations/`.

## Développement

```bash
cd chumssd-gestion
npm install          # dépendances (Electron)
npm start            # lancer l’application de bureau
npm run web          # lancer la version navigateur sur http://localhost:5173
```

### Publier une nouvelle version

Chaque modification de `chumssd-gestion/` envoyée sur `main` relance GitHub Actions. Il fabrique le `.dmg` (Mac) et le `.exe` (Windows) et les met dans la Release `gestion-v<version>`.

Pour une nouvelle Release, changez `"version"` dans `chumssd-gestion/package.json` (ex. `1.0.1`) avant d’envoyer vos modifications. Sinon, les fichiers de la Release actuelle sont remplacés.
