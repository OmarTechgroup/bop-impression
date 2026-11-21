# Sprint 1 — Utilisateurs, droits, sites, dépôts, caisses, journal d'audit

**Objectif du sprint :** un administrateur se connecte, crée les sites, dépôts, caisses et utilisateurs, affecte les caissiers aux caisses ; chaque action sensible est tracée.

**Capacité :** 29 points · **Démo :** l'admin crée un caissier, l'affecte à « Caisse 1 · Comptoir », le caissier se connecte et ne voit pas l'administration.

## Rôles et droits

| Permission                                                | ADMIN | GERANT (son site) | CAISSIER |
| --------------------------------------------------------- | ----- | ----------------- | -------- |
| `users.manage` — gérer les utilisateurs                   | ✅    | —                 | —        |
| `sites.manage` — sites, dépôts, paramètres de facturation | ✅    | —                 | —        |
| `caisses.manage` — caisses et affectations                | ✅    | ✅                | —        |
| `audit.view` — journal des opérations                     | ✅    | ✅                | —        |
| `dashboard.view`                                          | ✅    | ✅                | ✅       |

L'admin n'est rattaché à aucun site (il voit tout). Gérant et caissier sont rattachés à un site ; tout accès à une ressource d'un autre site renvoie 404.

## User stories

| ID    | Story                                                                                                                          | Pts | Critères d'acceptation                                                                                                                                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------------------ | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1-01 | En tant qu'utilisateur, je me connecte avec mon e-mail **ou** mon téléphone et mon mot de passe                                | 5   | Mot de passe haché (bcrypt) ; session régénérée à la connexion ; message d'erreur identique pour identifiant ou mot de passe faux ; 10 tentatives max / 15 min ; compte désactivé refusé ; déconnexion en POST avec CSRF |
| S1-02 | En tant que nouvel utilisateur, je dois changer mon mot de passe provisoire à la première connexion                            | 2   | Toute page redirige vers le changement tant que `must_change_password` ; 8 caractères minimum ; confirmation identique                                                                                                   |
| S1-03 | En tant qu'admin, je gère les utilisateurs (créer, modifier, désactiver, réinitialiser le mot de passe)                        | 5   | Rôle + site obligatoires (sauf admin) ; e-mail/téléphone uniques ; mot de passe provisoire affiché une seule fois ; impossible de se désactiver soi-même                                                                 |
| S1-04 | En tant qu'admin, je gère les sites (code, nom, coordonnées, NINEA, RCCM, TVA désactivée par défaut) et leurs dépôts           | 5   | Code de site unique (utilisé dans la numérotation `FAC-<code>-…`) ; un dépôt principal par site ; « Site principal » + « Dépôt principal » créés à l'installation                                                        |
| S1-05 | En tant qu'admin ou gérant, je gère les caisses (code, libellé, plafond d'espèces, seuil d'écart) et j'y affecte des caissiers | 5   | Code unique par site ; seuls les caissiers/gérants du même site peuvent être affectés ; gérant limité à son site                                                                                                         |
| S1-06 | En tant qu'admin ou gérant, je consulte le journal des opérations                                                              | 3   | Filtres action/utilisateur/période ; pagination ; avant/après en JSON ; gérant limité à son site                                                                                                                         |
| S1-07 | Le menu n'affiche que les modules autorisés ; l'utilisateur connecté apparaît dans le menu                                     | 2   | Caissier : pas de lien Administration ; `/admin` → 403                                                                                                                                                                   |
| S1-08 | Données initiales et migrations                                                                                                | 2   | `db:migrate` crée les tables ; `db:seed` crée site, dépôt, caisse et admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD`) de façon idempotente                                                                                       |

## Décisions techniques

- Montants en `INTEGER` FCFA (plafond, seuil). Les cumuls seront calculés en SQL.
- Identifiant de connexion = e-mail ou téléphone (les caissiers n'ont pas tous un e-mail).
- Validation des formulaires avec `zod` ; messages d'erreur en français affichés sous chaque champ.
- Journal d'audit écrit par `audit.service` ; ne contient jamais de mot de passe ni de hash.
- Tests d'intégration sur SQLite en mémoire (`sequelize.sync`) ; la production utilise MySQL via les migrations.
