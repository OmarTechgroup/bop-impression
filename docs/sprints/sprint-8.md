# Sprint 8 — Rapports et tableau de bord

**Objectif :** donner à chacun les chiffres utiles à son niveau : le caissier ses ventes, le gérant son site, l'administrateur tous les sites ; rapports par caisse et globaux, par jour, semaine ou mois, exportables en PDF ; tableau de bord branché sur les vraies données (maquette validée).

**Démo :** le gérant ouvre le tableau de bord : CA du jour comparé à hier, taux d'encaissement, caisses ouvertes avec leurs espèces, commandes à suivre, top prestations, évolution revenus / dépenses / bénéfice sur 30 jours, 6 ou 12 mois. Il exporte le rapport de la semaine de la Caisse 1 en PDF.

## User stories

| ID    | Story                                                      | Pts | Critères d'acceptation                                                                                                                                                       |
| ----- | ---------------------------------------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S8-01 | Je consulte le rapport d'une période                       | 8   | Jour / semaine / mois / dates libres ; filtres site, caisse, utilisateur ; portée : caissier = ses opérations, gérant = son site, admin = tout                               |
| S8-02 | Le rapport donne ventes, encaissements, dépenses, résultat | 5   | CA (commandes non annulées), remises, panier moyen, encaissé net (encaissements − remboursements, annulations exclues), dépenses, bénéfice, reste à recouvrer               |
| S8-03 | Le rapport détaille par caisse, mode, utilisateur          | 3   | Encaissements par mode / caisse / utilisateur ; dépenses par catégorie ; top prestations (CA, quantité) ; écarts de caisse de la période                                    |
| S8-04 | J'exporte le rapport en PDF                                | 3   | Même contenu, en-tête BOP, période et filtres rappelés                                                                                                                       |
| S8-05 | Le tableau de bord affiche les vraies données              | 8   | Indicateurs du jour (vs hier), stock faible, revenus / dépenses / bénéfice (30 j, 6 mois, 12 mois), caisses en direct, commandes à suivre, top prestations, 7 jours, modes, catégories |

## Décisions

- Revenus = chiffre d'affaires des commandes non annulées (date de création) ; dépenses = dépenses actives (date de dépense) ; bénéfice = revenus − dépenses. L'encaissé reste affiché à part (trésorerie).
- Calculs en JavaScript sur les lignes de la période (volume d'une imprimerie : quelques milliers de lignes par mois) : code simple, identique sur MySQL et SQLite. Période limitée à 13 mois.
- Graphiques en SVG générés côté serveur : aucune bibliothèque, compatibles CSP, lisibles sans JavaScript.
