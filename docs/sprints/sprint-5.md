# Sprint 5 — Clients et commandes

**Objectif :** enregistrer les clients (particuliers / revendeurs) et saisir les commandes depuis le comptoir : lignes du catalogue ou lignes libres, calcul au m², prix de base modifiables, options ; suivre l'avancement et filtrer par caisse, utilisateur et site. Les paiements (acompte, solde) arrivent au sprint 6.

**Démo :** Awa crée la cliente « Boutique Keur Fatou » (revendeur), saisit une commande : bâche 3 m × 2 m × 2 à 5 000 F/m², flyers A5 avec recto/verso au tarif revendeur, une ligne libre « Maquette logo » à 10 000 F ; la commande CMD-SP-2026-00001 passe « Prête » puis « Livrée ».

## User stories

| ID    | Story                                                                     | Pts | Critères d'acceptation                                                                                                                                                 |
| ----- | ------------------------------------------------------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S5-01 | Je gère mes clients : nom, téléphone, e-mail, adresse, type, notes        | 5   | Chaque utilisateur voit **ses** clients, le gérant ceux de son site, l'admin tous ; recherche nom / téléphone ; fiche avec l'historique des commandes                  |
| S5-02 | Je crée une commande avec des lignes du catalogue                         | 8   | Prix proposé selon le type de client (revendeur / particulier), **modifiable** ; options cochables ; quantité entière > 0 ; total recalculé côté serveur               |
| S5-03 | Je saisis une ligne au m²                                                 | 3   | Largeur × hauteur en **m (défaut)** ou cm ; surface et montant affichés en direct ; recalcul serveur                                                                   |
| S5-04 | Je saisis une ligne libre (prestation hors catalogue)                     | 2   | Désignation + mode (unité / m²) + prix obligatoires                                                                                                                    |
| S5-05 | La commande est rattachée à son site, à son auteur et à la caisse ouverte | 3   | Numéro **par site et par année** `CMD-<site>-<année>-<n°>` sans trou ni doublon ; caisse = session ouverte de l'auteur (sinon aucune) ; client « de passage » possible |
| S5-06 | Je fais avancer la commande : en cours → prête → livrée, ou annulée       | 3   | Lignes modifiables uniquement « en cours » ; annulation avec motif ; historique horodaté des changements                                                               |
| S5-07 | Je retrouve les commandes                                                 | 3   | Filtres statut, site, caisse, utilisateur, client, période, n° ; caissier : ses commandes ; gérant : son site ; admin : tout                                           |

## Décisions

- Le prix catalogue de la ligne (`prix_base`) est conservé à côté du prix pratiqué : les rapports montreront les remises consenties.
- Le nom, le téléphone et le type du client sont recopiés sur la commande (la facture reste juste si la fiche change).
- Compteur de numérotation générique (`sequences`) réutilisé pour les devis, factures et reçus.
- Statuts de commande : `EN_COURS`, `PRETE`, `LIVREE`, `ANNULEE`. Le statut de paiement (non payée / acompte / payée) est calculé au sprint 6.
