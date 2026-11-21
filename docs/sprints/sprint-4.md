# Sprint 4 — Stock par dépôt

**Objectif :** suivre les supports stockés (t-shirts, polos, casquettes, clés USB, mugs…) dépôt par dépôt : entrées fournisseurs, sorties, transferts entre dépôts (même entre sites), seuils d'alerte et inventaire. Le service de consommation est prêt pour les ventes du sprint 6.

**Démo :** réception de 100 t-shirts au dépôt principal (BL fournisseur), transfert de 30 vers le dépôt d'un autre site, réception par le gérant, seuil d'alerte à 20, inventaire qui constate 2 t-shirts manquants.

## User stories

| ID    | Story                                                                                             | Pts | Critères d'acceptation                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S4-01 | Je vois le stock d'un dépôt : quantité, seuil, état (rupture / faible / ok)                       | 5   | Seulement les articles « stockés » ; filtre « à réapprovisionner » ; recherche ; gérant et caissier limités aux dépôts de leur site                                         |
| S4-02 | J'enregistre une entrée (réception fournisseur) ou une sortie (casse, usage interne) multi-lignes | 5   | Quantités entières > 0 ; motif obligatoire pour une sortie ; une sortie ne peut pas rendre le stock négatif ; coût unitaire facultatif à l'entrée ; tout en une transaction |
| S4-03 | Je transfère du stock vers un autre dépôt, le dépôt destinataire confirme la réception            | 5   | Le stock quitte la source à l'envoi, arrive à la réception ; annulation possible avant réception (retour à la source) ; transferts inter-sites autorisés                    |
| S4-04 | Je fixe un seuil d'alerte par article et par dépôt                                                | 2   | Seuil entier ≥ 0 ; alerte quand quantité ≤ seuil ; carte « Stock faible » sur l'accueil                                                                                     |
| S4-05 | Je fais l'inventaire d'un dépôt                                                                   | 5   | Saisie des quantités comptées ; les écarts génèrent des ajustements tracés ; ligne vide = article non compté (inchangé)                                                     |
| S4-06 | Je consulte l'historique des mouvements                                                           | 3   | Filtres dépôt, article, type, période ; chaque mouvement indique l'auteur et la référence                                                                                   |
| S4-07 | Nomenclature : une prestation peut consommer des supports                                         | 3   | Ex. « Kit mariage » consomme 1 sac + 1 étiquette ; utilisée par le service `consommer()` au sprint 6                                                                        |

## Règles

- Le stock est un **solde par (article, dépôt)** mis à jour dans la même transaction que le mouvement, avec verrou de ligne ; les mouvements sont **immuables** (comme en caisse).
- Quantités entières (pièces). Types de mouvements : entrée, sortie, transfert sortant / entrant, inventaire, vente, retour de vente.
- Droits : `stock.view` (tous), `stock.manage` (admin ; gérant sur les dépôts de son site).

## Remarque métier

Dans la grille BOP, le support est vendu sur une ligne séparée (ex. « T-shirt (support) » 1 500 F + « Impression DTF » 3 000 F). La vente du support décrémente donc directement son stock ; la nomenclature n'est utile que pour les prestations « tout compris ». Aucune nomenclature n'est créée par défaut.
