# Sprint 3 — Catalogue d'imprimerie

**Objectif :** le catalogue BOP Impression est en ligne (grille de prix importée), consultable par tous, modifiable par l'administrateur, et le moteur de prix (client / revendeur, options, lot, m²) est prêt pour les commandes du sprint 5.

**Démo :** l'admin ouvre « Sacs noirs », change le prix revendeur du GM, ajoute la variante « XXL », crée « Bâche imprimée » au m² ; un caissier consulte le catalogue sur son téléphone.

## Modèle

| Élément        | Rôle                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Catégorie**  | Sacs & emballages, Imprimés papier, Textile, Objets personnalisés, Grand format                                                                        |
| **Prestation** | Ex. « Sac noir ». Mode de tarification : à l'unité, au lot, au m². Unité affichée (lot, pièce, feuille A3…). `suivi_stock` = article stocké (sprint 4) |
| **Variante**   | Ex. GM, MM, PM. Référence unique, prix client, prix revendeur (vide = prix client), coût de revient facultatif                                         |
| **Option**     | Supplément payant par unité vendue (ex. « Couleur » +2 000, « Recto/verso » +2 000), montant client et revendeur                                       |

## User stories

| ID    | Story                                                                        | Pts | Critères d'acceptation                                                                                                                                              |
| ----- | ---------------------------------------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S3-01 | En tant qu'utilisateur, je consulte le catalogue par catégorie et je cherche | 5   | Recherche sur prestation, variante, référence ; filtre catégorie ; prix client et revendeur visibles ; lisible sur mobile                                           |
| S3-02 | En tant qu'admin, je crée / modifie une prestation avec ses variantes        | 8   | Au moins une variante active ; prix entiers ≥ 0 ; référence unique générée si vide ; une variante retirée est désactivée (jamais supprimée : historique des ventes) |
| S3-03 | En tant qu'admin, je gère les options payantes d'une prestation              | 3   | Libellé + supplément client/revendeur ; désactivation possible                                                                                                      |
| S3-04 | En tant qu'admin, je gère les catégories                                     | 2   | Création, renommage, ordre, désactivation                                                                                                                           |
| S3-05 | Moteur de prix réutilisable (commandes, devis)                               | 5   | Prix selon le type de client ; lot / unité : qté × prix ; m² : L × H (m ou cm, **m par défaut**) × qté × prix ; options × qté ; arrondi au franc ; testé            |
| S3-06 | Import de la grille de prix fournie (PDF)                                    | 3   | ~50 variantes importées, idempotent ; option « Couleur » sur les sacs, « Recto/verso » sur les étiquettes cartes                                                    |

## Hypothèses (à confirmer avec le client)

- Quantité par lot inconnue : les prestations « au lot » sont importées sans quantité ; l'admin la renseigne.
- Le supplément d'option s'applique **par unité vendue** : par lot pour une prestation au lot, par pièce à l'unité, par exemplaire pour une prestation au m².
- « Bâche imprimée » (m²) est créée **désactivée** : son prix au m² n'est pas dans la grille.
- T-shirts, polos, casquettes, clés USB et mugs sont marqués « article stocké » (supports) pour le sprint 4.
