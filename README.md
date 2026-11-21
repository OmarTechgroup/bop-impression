# BOP Impression · Gestion

PWA responsive (mobile et ordinateur) de gestion pour une imprimerie : caisses, clients, commandes, catalogue de prestations, stock multi-dépôts, paiements, dépenses, facturation (WhatsApp), rapports, comptabilité et notifications.

**Stack :** Node.js 22 · Express 5 · EJS · Tailwind CSS 4 · MySQL 8 · Sequelize 6 · pdfkit · Firebase Cloud Messaging.

**Version 1.4.0** — 15 sprints livrés (S0 à S14), 149 tests automatisés.

| Document | Contenu |
| --- | --- |
| [docs/deploiement.md](docs/deploiement.md) | Mise en production sur le VPS : MySQL, PM2, Nginx, HTTPS, sauvegardes, Firebase, mises à jour |
| [docs/recette.md](docs/recette.md) | Cahier de recette par module, à dérouler avec le client |
| [docs/guide-utilisateur.md](docs/guide-utilisateur.md) | Guide de formation par rôle (caissier, gérant, administrateur) |
| [docs/sprints/](docs/sprints/) | Plans de sprint (user stories, critères d'acceptation, décisions) |

## Fonctionnalités

| Module | Contenu | Sprint |
| --- | --- | --- |
| Socle | PWA installable, hors ligne, sécurité (CSP, CSRF, sessions MySQL, limitation de débit) | 0 |
| Comptes | Connexion e-mail / téléphone, rôles Administrateur / Gérant / Employé, sites, dépôts, caisses, journal des opérations | 1 |
| Caisse | Ouverture avec fond (comptage par coupure), mouvements, contre-passation, clôture avec écart, validation, ticket 80 mm | 2 |
| Catalogue | Prestations à l'unité, au lot, au m² ; prix client / revendeur ; options ; grille BOP importée | 3 |
| Stock | Par dépôt, entrées, sorties, transferts inter-sites, inventaires, seuils d'alerte | 4 |
| Clients & commandes | Clients par utilisateur, lignes catalogue / libres / m² (m ou cm), prix modifiables, numérotation par site, statuts | 5 |
| Paiements & dépenses | Acompte à la création, paiements, solde, remboursement, sortie de stock à la livraison ; dépenses avec justificatif | 6 |
| Facturation & notifications | Devis, factures, reçus PDF numérotés par site ; partage WhatsApp (lien signé) ; notifications dans l'application + push FCM | 7 |
| Rapports | Tableau de bord temps réel ; rapports jour / semaine / mois par caisse, utilisateur, site ; export PDF | 8 |
| Comptabilité | Journal en partie double généré (SYSCOHADA simplifié), balance, trésorerie, compte de résultat ; exports CSV / PDF | 9 |
| Production | Déploiement PM2 + Nginx, sauvegardes, durcissement, recette, formation | 10 |
| Mobile | Écrans caissier conformes aux maquettes (caisse, commande, paiement, clôture), menu par rôle, données de démo | 11 |
| Listes | Indicateurs clés (KPI) en tête de chaque liste, calculés sur tout le filtre ; pagination (25 par page) | 12 |
| Employés & bilans | Employé de machine : accès limité à son poste, rapport de la semaine et versement du samedi ; comptabilité en bilans semaine / mois / année (par caisse, évolution, détail, marge) | 14 |
| Interface | Refonte visuelle : cartes sans bordure à ombre douce, plus de rayures, hiérarchie des boutons, états vides, focus et contrastes accessibles ; tableaux de bord et graphiques animés (`public/js/anime.js`) | 13 |

## Démarrage en local

Prérequis : Node.js 22 ou plus, et Docker Desktop (pour MySQL) ou un MySQL 8 existant.

```bash
cp .env.example .env          # puis renseigner les mots de passe et SESSION_SECRET
docker compose up -d          # base MySQL 8.4 de développement
npm install
npm run db:migrate            # crée les tables
npm run db:seed               # site, dépôt, caisse, catalogue BOP, catégories de dépense, compte administrateur
npm run db:demo               # facultatif : 30 jours de données de démo (jamais en production)
npm run dev                   # serveur + compilation Tailwind en direct
```

Application : http://localhost:3000. Santé : http://localhost:3000/health (`200` si la base répond, `503` sinon).

Sans base de données, mettre `SESSION_STORE=memory` dans `.env` pour démarrer quand même (développement uniquement).

## Scripts

| Commande | Rôle |
| --- | --- |
| `npm run dev` | serveur avec rechargement + Tailwind en mode watch |
| `npm run build` | CSS de production minifié (`public/css/app.css`) |
| `npm start` | serveur de production (en production : `pm2 start ecosystem.config.js --env production`) |
| `npm run db:migrate` / `db:migrate:undo` / `db:seed` | migrations et données initiales (sequelize-cli) |
| `npm run db:demo` | données de démo : 2 sites, 5 comptes `@demo.bop.sn` (mot de passe `Demo-2026!`), 30 jours d'activité |
| `node scripts/captures-revue.js` | captures de revue de tous les écrans, ordinateur et téléphone (outil de développement) |
| `node scripts/captures.js` | captures 390 × 844 des écrans mobiles (outil de développement, Chrome local) |
| `npm test` | tests Jest + Supertest (SQLite en mémoire ; `TEST_DB=mysql npm test` sur MySQL `<DB_NAME>_test`) |
| `npm run lint` / `npm run format` | ESLint / Prettier |

## Organisation du code

```
src/
  app.js              construction de l'application Express (testable)
  server.js           démarrage : base, sessions, maintenance quotidienne, arrêt propre
  config/             env (contrôles de production), base, sessions, permissions, logger
  middlewares/        sécurité (Helmet, CSRF, rate limit), authentification, téléversement, erreurs
  routes/ controllers/ services/   HTTP → règles métier (services testés)
  models/             modèles Sequelize (chargés automatiquement)
  database/           migrations et seeders
  views/              layouts, partials (graphiques SVG), pages (EJS)
public/               sw.js (cache + push), manifeste, icônes, scripts navigateur
deploy/               nginx.conf, backup.sh
storage/              fichiers privés (justificatifs) — hors dépôt git
tests/                tests automatisés
```

## Conventions

- **Montants** : entiers en FCFA, jamais de flottants (`src/utils/money.js`). Prix TTC ; TVA ventilée sur les documents si activée sur le site.
- **Dates** : stockées en UTC (Dakar = UTC+0).
- **Écritures définitives** : mouvements de caisse, mouvements de stock, paiements et documents émis ne se modifient ni ne se suppriment ; on corrige par contre-passation ou réémission.
- **Numérotation** : par site et par année, sans trou (`CMD`, `DEV`, `FAC`, `REC`, `DEP`-`<site>`-`<année>`-`<n°>`).
- **Portée des données** : caissier = ses opérations, gérant = son site, administrateur = tout.
- **Listes** : `paginer()` (`src/utils/pagination.js`) + partiels `kpis` et `pagination` ; les KPI sont calculés en SQL avec les mêmes filtres et la même portée que la liste.
- **Formulaires** : champ caché `_csrf` ; en JavaScript, `window.bopFetch()` ajoute l'en-tête `X-CSRF-Token`.
- **Nom affiché** : variable `APP_NAME` (par défaut « BOP Impression »).
- **Sécurité des dépendances** : `mysql2` forcé en version corrigée via `overrides`. L'avis restant sur `uuid` (via Sequelize) ne s'applique pas : Sequelize n'utilise pas le paramètre `buf` concerné.
