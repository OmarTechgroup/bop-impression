# Sprint 9 — Comptabilité

**Objectif :** produire automatiquement, à partir des opérations déjà saisies (commandes, encaissements, dépenses, clôtures), un journal comptable en partie double (plan SYSCOHADA simplifié), la balance, la trésorerie et un compte de résultat simplifié, exportables pour le comptable.

**Démo :** l'administrateur choisit « novembre », lit le compte de résultat (prestations − charges = résultat), vérifie la trésorerie par compte (caisse, Wave, Orange Money, banque), puis exporte le journal au format CSV pour son cabinet comptable et le compte de résultat en PDF.

## User stories

| ID    | Story                                              | Pts | Critères d'acceptation                                                                                                                                                         |
| ----- | -------------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S9-01 | Le journal est généré sans double saisie           | 8   | Ventes (411 / 706, TVA 4431 si activée), encaissements (5xx / 411), remboursements, dépenses (6xx / 5xx), apports et remises au coffre (585), écarts de caisse (658 / 758) ; chaque écriture équilibrée |
| S9-02 | Je consulte la balance                             | 3   | Totaux débit / crédit et solde par compte ; total débit = total crédit                                                                                                         |
| S9-03 | Je suis la trésorerie                              | 3   | Par compte de trésorerie : solde d'ouverture, entrées, sorties, solde de clôture de la période                                                                                 |
| S9-04 | Je lis le compte de résultat simplifié             | 3   | Produits (prestations HT, produits divers) − charges par compte = résultat ; remises accordées en information                                                                  |
| S9-05 | J'exporte pour le comptable                        | 3   | Journal et balance en CSV (séparateur « ; », UTF-8 lisible par Excel) ; compte de résultat en PDF                                                                              |

## Décisions

- Comptabilité **générée** (calculée à la demande) et non stockée : elle reste toujours cohérente avec les opérations ; les corrections passent par les opérations elles-mêmes (annulations, contre-passations).
- Comptes de trésorerie par mode : espèces 571, Wave 5212, Orange Money 5213, Free Money 5214, carte / chèque / virement 521 ; virements internes (apports, remises au coffre) 585.
- Les dépenses sont lues dans le module Dépenses (y compris celles payées en caisse) : pas de double comptage avec les mouvements de caisse.
- Une commande annulée n'est pas comptabilisée en vente ; ses encaissements et remboursements restent au journal de trésorerie (411 soldé).
- Accès : administrateur (tous les sites) et gérant (son site).
