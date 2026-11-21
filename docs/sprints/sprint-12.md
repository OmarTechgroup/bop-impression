# Sprint 12 — Indicateurs (KPI) et pagination des listes

**Objectif :** chaque page de liste affiche en tête ses indicateurs clés, calculés sur **tout** le résultat filtré (pas seulement la page affichée), et se parcourt page par page. Aujourd'hui, une seule page est paginée (journal) et les autres tronquent à 100–500 lignes, avec des totaux faux au-delà.

## User stories

| ID     | Story | Pts | Critères d'acceptation |
| ------ | ----- | --- | ---------------------- |
| S12-01 | Composants communs KPI et pagination | 3 | Partiel `kpis` (2 colonnes sur téléphone, 4 sur ordinateur ; libellé, valeur, note, ton) ; partiel `pagination` (Précédent / numéros / Suivant, « 26–50 sur 296 », filtres conservés) ; utilitaire `lirePage` (25 par page, page hors limites ramenée à la dernière) |
| S12-02 | Commandes | 3 | KPI : commandes (hors annulées), chiffre d'affaires, encaissé, reste à encaisser — selon les filtres ; pagination |
| S12-03 | Clients | 2 | KPI : clients, revendeurs, nouveaux ce mois, créances clients ; pagination |
| S12-04 | Dépenses | 2 | KPI : total, nombre, première catégorie, dépense moyenne — selon les filtres ; répartition par catégorie sur tout le résultat ; pagination |
| S12-05 | Devis & factures | 2 | KPI : factures émises (montant), devis, reçus encaissés, documents annulés ; pagination |
| S12-06 | Stock | 3 | KPI du dépôt : articles suivis, en alerte, en rupture, valeur du stock (coût de revient) ; pagination de l'historique et des transferts |
| S12-07 | Sessions de caisse | 2 | KPI : sessions ouvertes, à valider, écarts cumulés, encaissé ; pagination |
| S12-08 | Catalogue, utilisateurs, notifications, journal | 2 | KPI catalogue (prestations actives, catégories, sans coût de revient, au m²) ; KPI utilisateurs (actifs, par rôle) + pagination ; notifications (non lues) + pagination ; journal passé au partiel commun |

**Total : 19 points.**

## Décisions

- 25 lignes par page ; numéro de page dans l'URL (`?page=3`), donc partageable et compatible avec le bouton Retour.
- Les KPI sont calculés en SQL (`COUNT`, `SUM`) avec exactement les mêmes filtres et la même portée (caissier / gérant / admin) que la liste.
- Catalogue : pas de pagination (liste groupée par catégorie, consultée en entier) ; uniquement des KPI.
- Les écrans qui ont déjà leurs indicateurs (tableau de bord, rapports, comptabilité, caisse) ne changent pas.
