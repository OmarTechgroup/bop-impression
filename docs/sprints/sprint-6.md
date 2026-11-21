# Sprint 6 — Paiements de commande et dépenses

**Objectif :** encaisser les commandes (acompte à la création, paiements successifs, solde), suivre le reste à payer, rembourser une commande annulée, sortir le stock à la livraison et enregistrer les dépenses avec justificatif.

**Démo :** Awa ouvre sa caisse, crée une commande de 54 000 F avec un acompte de 20 000 F en espèces (statut paiement « Acompte »), encaisse 34 000 F en Wave au retrait (« Payée »), livre : les t-shirts sortent du dépôt. Elle enregistre une dépense « Papier A4 » de 15 000 F payée depuis sa caisse, photo du reçu jointe.

## User stories

| ID    | Story                                                     | Pts | Critères d'acceptation                                                                                                                                       |
| ----- | --------------------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S6-01 | Je saisis un acompte en créant la commande                | 3   | Montant + mode ; impossible sans caisse ouverte sur le site ; ne dépasse pas le total ; même transaction que la commande                                       |
| S6-02 | J'encaisse un paiement ou je solde une commande           | 5   | Mouvement ENCAISSEMENT dans **ma** session ouverte, référence = n° de commande ; « Solder » propose le reste ; pas de trop-perçu                             |
| S6-03 | Je vois l'état du paiement                                | 2   | Non payée / Acompte / Payée / À rembourser, payé et reste à payer sur la fiche et la liste ; filtre « reste à payer »                                        |
| S6-04 | J'annule un paiement erroné                               | 2   | Contre-passation dans la session encore ouverte (depuis la commande ou la caisse) : le payé de la commande est recalculé                                    |
| S6-05 | Je rembourse une commande annulée                         | 3   | Mouvement REMBOURSEMENT (sortie) ; espèces suffisantes ; jamais plus que le payé                                                                            |
| S6-06 | Le stock sort à la livraison                              | 3   | Passage à « Livrée » : `consommer()` pour chaque ligne du catalogue, dépôt principal du site, stock négatif autorisé et signalé ; une seule fois             |
| S6-07 | Je modifie une commande déjà payée en partie              | 1   | Autorisé tant que « en cours » et que le nouveau total ≥ payé                                                                                                |
| S6-08 | J'enregistre une dépense                                  | 5   | Catégorie, libellé, montant, date, fournisseur ; payée **depuis ma caisse** (mouvement DEPENSE) ou **hors caisse** (mode) ; justificatif photo/PDF ≤ 5 Mo     |
| S6-09 | Je retrouve et annule les dépenses                        | 3   | Filtres catégorie, site, caisse, utilisateur, période ; caissier : les siennes, gérant : son site, admin : tout ; annulation motivée (contre-passation)       |
| S6-10 | L'admin gère les catégories de dépenses                   | 1   | Liste initiale (consommables, supports, transport, loyer, électricité/eau, salaires, internet/téléphone, entretien, divers) ; ajout, archivage              |

## Décisions

- `commandes.montant_paye` est dénormalisé et mis à jour dans la même transaction que le mouvement (verrou sur la commande) ; la table `commande_paiements` garde le détail (lien unique vers le mouvement de caisse).
- Une livraison à crédit est permise (revendeurs) : la fiche affiche le reste dû.
- Le stock sort à la **livraison** (statut définitif) : pas de remise en stock à gérer à l'annulation.
- Le bouton « Dépense » rapide de la caisse crée aussi une dépense (catégorie « Divers ») : les rapports n'ont qu'une source.
- Justificatifs stockés hors du dossier public (`storage/justificatifs`), servis seulement aux personnes autorisées ; type vérifié par signature (JPEG, PNG, WebP, PDF).
- Nouveau type de mouvement de caisse `REMBOURSEMENT` (sortie).
