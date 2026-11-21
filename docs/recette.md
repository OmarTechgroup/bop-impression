# Cahier de recette — BOP Impression · Gestion

À dérouler par le client sur l'environnement de préproduction, avec un compte de chaque rôle. Cocher OK ou KO et noter toute remarque. Les montants sont donnés à titre d'exemple.

**Comptes de test à créer :** 1 administrateur, 1 gérant (Site principal), 2 caissiers (Awa sur Caisse 1, Moussa sur Caisse 2).

## 1. Connexion et sécurité

| # | Scénario | Résultat attendu | OK/KO |
|---|---|---|---|
| 1.1 | Se connecter avec l'e-mail, puis avec le téléphone | Accès au tableau de bord | |
| 1.2 | Première connexion avec un mot de passe provisoire | Changement de mot de passe obligatoire | |
| 1.3 | 10 mots de passe faux de suite | Blocage temporaire de 15 minutes | |
| 1.4 | Un caissier ouvre `/admin` ou `/comptabilite` | Accès refusé (403) | |
| 1.5 | Installer l'application sur le téléphone (bouton « Installer ») | Icône BOP sur l'écran d'accueil, ouverture plein écran | |
| 1.6 | Couper Internet et naviguer | Bandeau « hors ligne », page hors ligne pour les pages non visitées | |

## 2. Caisse

| # | Scénario | Résultat attendu | OK/KO |
|---|---|---|---|
| 2.1 | Awa ouvre la Caisse 1 avec un fond compté (billets et pièces) | Fond calculé, session ouverte | |
| 2.2 | Moussa tente d'ouvrir la Caisse 1 déjà ouverte | Refusé | |
| 2.3 | Apport de 10 000, retrait au coffre de 5 000, dépense rapide de 1 000 | Espèces théoriques mises à jour ; la dépense apparaît dans **Dépenses** (Divers) | |
| 2.4 | Annuler un mouvement avec un motif | Contre-passation visible, total corrigé | |
| 2.5 | Clôturer avec un écart de 2 000 au-delà du seuil sans justification | Justification exigée | |
| 2.6 | Clôturer avec justification | Statut « à valider », le gérant reçoit une notification | |
| 2.7 | Le gérant valide la session ; imprimer le ticket 80 mm | Ticket lisible | |

## 3. Catalogue et stock

| # | Scénario | Résultat attendu | OK/KO |
|---|---|---|---|
| 3.1 | Vérifier les prix de la grille (flyers, cartes, sacs, t-shirts…) | Conformes au tableau de prix | |
| 3.2 | Activer « Bâche imprimée » et saisir son prix au m² | Disponible dans les commandes | |
| 3.3 | Entrée de stock de 50 t-shirts avec n° de BL | Stock à 50, historique tracé | |
| 3.4 | Fixer un seuil d'alerte de 10 | Alerte affichée sous le seuil, notification au gérant | |
| 3.5 | Transfert vers un 2ᵉ dépôt puis réception | Stocks des deux dépôts à jour | |
| 3.6 | Inventaire avec un écart | Ajustement tracé | |

## 4. Clients, commandes et paiements

| # | Scénario | Résultat attendu | OK/KO |
|---|---|---|---|
| 4.1 | Créer un client revendeur | Visible par son auteur, le gérant et l'admin seulement | |
| 4.2 | Commande : bâche 3 m × 2 m × 2, flyers avec recto/verso, ligne libre « Maquette » | Totaux exacts, tarif revendeur appliqué | |
| 4.3 | Saisir les dimensions en cm (300 × 200) | Même surface (6 m²) | |
| 4.4 | Baisser un prix | Remise visible (prix barré) | |
| 4.5 | Acompte de 20 000 en espèces à la création | Statut « Acompte », reçu REC et facture FAC émis | |
| 4.6 | Encaisser le solde en Wave | Statut « Payée », reste 0 | |
| 4.7 | Annuler un paiement (même session ouverte) | Payé recalculé, reçu barré « annulé » | |
| 4.8 | Passer la commande « Prête » puis « Livrée » | L'auteur est notifié ; les articles stockés sortent du stock | |
| 4.9 | Annuler une commande payée | Statut « À rembourser » ; remboursement possible, jamais plus que le payé | |
| 4.10 | Filtrer les commandes par caisse, utilisateur, « reste à payer » | Listes correctes | |

## 5. Documents et WhatsApp

| # | Scénario | Résultat attendu | OK/KO |
|---|---|---|---|
| 5.1 | Émettre un devis | PDF DEV avec logo, mentions du site, zone « bon pour accord » | |
| 5.2 | Bouton WhatsApp sur la facture | WhatsApp s'ouvre sur le numéro du client avec le message et le lien | |
| 5.3 | Ouvrir le lien reçu sur un autre téléphone (sans compte) | Le PDF s'affiche | |
| 5.4 | Modifier une commande facturée (total différent) | Nouvelle facture, l'ancienne est marquée « annulée » | |
| 5.5 | Activer la TVA sur le site (18 %) | Nouvelles factures avec HT / TVA / TTC | |

## 6. Dépenses

| # | Scénario | Résultat attendu | OK/KO |
|---|---|---|---|
| 6.1 | Dépense « Papier » payée depuis la caisse, photo du reçu | Mouvement de caisse créé, justificatif consultable | |
| 6.2 | Dépense « Loyer » hors caisse (Wave) | Aucune incidence sur la caisse | |
| 6.3 | Joindre un fichier de plus de 5 Mo ou un format non autorisé | Refusé avec message clair | |
| 6.4 | Annuler une dépense de caisse | Montant remis en caisse | |

## 7. Rapports, tableau de bord, comptabilité

| # | Scénario | Résultat attendu | OK/KO |
|---|---|---|---|
| 7.1 | Tableau de bord du gérant après les scénarios ci-dessus | CA, encaissé, reste à recouvrer, caisses ouvertes, top prestations cohérents | |
| 7.2 | Tableau de bord d'un caissier | Uniquement ses propres chiffres | |
| 7.3 | Rapport de la semaine filtré sur la Caisse 1, export PDF | Chiffres identiques à l'écran | |
| 7.4 | Comptabilité du mois : balance | « Équilibrée » (total débit = total crédit) | |
| 7.5 | Compte de résultat PDF, journal CSV ouvert dans Excel | Accents corrects, colonnes séparées | |

## 8. Administration

| # | Scénario | Résultat attendu | OK/KO |
|---|---|---|---|
| 8.1 | Créer un 2ᵉ site avec son dépôt et sa caisse | Numérotation propre au site (CMD-XX-…) | |
| 8.2 | Désactiver un utilisateur | Il ne peut plus se connecter | |
| 8.3 | Journal des opérations filtré par « Commandes » | Toutes les actions tracées avec auteur et date | |

**Validation :** recette prononcée le ____ / ____ / ______ par ______________________ (signature).
