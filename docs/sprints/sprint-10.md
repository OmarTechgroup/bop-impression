# Sprint 10 — Recette, mise en production et formation

**Objectif :** livrer une application exploitable en production sur le VPS : déploiement reproductible (Nginx, HTTPS, PM2), sauvegardes, durcissement, vérification sur MySQL 8, cahier de recette et guide utilisateur pour la formation.

## User stories

| ID     | Story                                                  | Pts | Critères d'acceptation                                                                                                                        |
| ------ | ------------------------------------------------------ | --- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| S10-01 | Les tests et migrations passent sur MySQL 8            | 3   | `TEST_DB=mysql npm test` vert ; `db:migrate` puis `db:migrate:undo:all` puis `db:migrate` sans erreur ; seeders idempotents                 |
| S10-02 | Le déploiement est documenté et reproductible          | 5   | Procédure VPS pas à pas (Ubuntu, Node 20, MySQL 8, Nginx, Certbot, PM2), fichiers prêts (`ecosystem.config.js`, `deploy/nginx.conf`)        |
| S10-03 | Les données sont sauvegardées chaque nuit              | 3   | Script `deploy/backup.sh` : dump MySQL + justificatifs, rotation 14 jours, restauration documentée                                           |
| S10-04 | La production est durcie                               | 3   | Démarrage refusé si secrets manquants ; proxy de confiance ; cookies sécurisés ; fichiers statiques versionnés ; dépendances auditées         |
| S10-05 | Les tâches de maintenance tournent seules              | 1   | Purge quotidienne des notifications lues anciennes (une seule instance PM2)                                                                   |
| S10-06 | Le client peut faire sa recette                        | 3   | Cahier de recette par module (scénarios, résultats attendus, case OK/KO)                                                                       |
| S10-07 | Les utilisateurs sont formés                           | 3   | Guide utilisateur par rôle (caissier, gérant, administrateur), en français simple                                                              |

## Décisions

- PM2 en mode cluster (2 instances) : les sessions sont en base, l'application est sans état ; la purge planifiée ne tourne que sur l'instance 0.
- Fichiers CSS/JS servis avec un paramètre de version (`?v=`) : cache long côté navigateur sans risque d'ancienne version après une mise à jour.
- S0-09 (VPS) et S0-10 (Firebase) restent conditionnés aux accès du client : tout est prêt pour être branché.
