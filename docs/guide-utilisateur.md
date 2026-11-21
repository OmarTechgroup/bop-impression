# Guide utilisateur — BOP Impression · Gestion

L'application s'utilise sur téléphone comme sur ordinateur. Sur téléphone, touchez **Installer** (ou « Ajouter à l'écran d'accueil ») pour l'ouvrir comme une application.

- **Menu** : en bas de l'écran sur téléphone (caissier : Caisse, Commandes, **+** nouvelle commande, Clients, Plus ; gérant et administrateur : Accueil à la place de Caisse, et Caisse à la place de Clients). **Plus** donne accès à tous les modules, au compte et à la déconnexion. Sur ordinateur, le menu est à gauche.
- **Cloche** : vos notifications (commande prête, écart de caisse, stock bas).
- Les montants sont en **francs CFA**, sans centimes.

---

## Employé (machine et caisse)

Chaque machine a sa caisse ; l'employé qui y travaille encaisse lui-même. À l'ouverture de l'application, il arrive directement sur **sa caisse** (pas de tableau de bord : les chiffres globaux sont réservés au gérant et à l'administrateur).

### Chaque samedi : rapport de la semaine et versement
1. **Caisse → Ma semaine** (ou menu **Rapport de la semaine**) : recettes du lundi au dimanche, jour par jour et par mode, dépenses, ce qui a déjà été versé.
2. **Espèces à verser** : le montant présent dans la caisse. Comptez-le et versez-le.
3. **Enregistrer le versement** : le montant est pré-rempli ; validez.
4. **Imprimer le rapport** si besoin. Les semaines précédentes restent consultables (flèches).

### Commencer la journée : ouvrir ma caisse
1. **Caisse** → choisissez votre caisse → **Ouvrir**.
2. Comptez le fond : billet par billet (le total se calcule seul) ou saisissez le montant global. Le fond laissé la veille est proposé.
3. Une caisse ne peut être ouverte que par une personne à la fois, et vous ne pouvez avoir qu'une caisse ouverte.

### Enregistrer une commande
1. Touchez **+**.
2. **Client** : choisissez un client enregistré ou laissez « client de passage » (nom et téléphone facultatifs). Le tarif (client ou revendeur) s'applique automatiquement.
3. **Articles** : choisissez la prestation. Le prix de base s'affiche ; vous pouvez le **modifier** (la remise est conservée).
   - **Au m²** (bâches…) : saisissez largeur et hauteur en **mètres** (par défaut) ou en **centimètres** ; la surface et le prix se calculent seuls.
   - **Options** (+ couleur, recto/verso) : cochez-les.
   - **Ligne libre** : pour une prestation hors catalogue (désignation et prix obligatoires).
4. **Acompte** : si le client paie maintenant, saisissez le montant et le mode (espèces, Wave, Orange Money…). Pour un paiement comptant, saisissez le total.
5. **Valider la commande**. Le numéro (ex. CMD-SP-2026-00042) est attribué.

### Encaisser, solder, rembourser
- Sur la fiche de la commande, **Encaisser** ouvre l'écran de paiement : le montant proposé est le **reste à payer** (boutons *Solder tout*, *50 %*, *10 000*), choisissez le mode puis **Encaisser X F en …**.
- Un reçu est émis à chaque paiement, la facture au premier paiement (ou à la livraison).
- Erreur de saisie ? **Annuler ce paiement** (avec un motif), tant que votre caisse est ouverte.
- Commande annulée déjà payée : bloc **Rembourser**.

### Envoyer un document au client
Bloc **Devis, factures et reçus** : **WhatsApp** ouvre la conversation avec le client, message et lien du PDF déjà écrits. **Partager…** envoie le PDF lui-même (téléphone). **Télécharger** pour imprimer.

### Suivre l'avancement
**Marquer prête** (le créateur de la commande est prévenu) → **Marquer livrée** (les articles en stock sortent automatiquement). Une commande ne se modifie que tant qu'elle est « en cours ».

### Dépenses
- Petite dépense : **Caisse → Dépense** (classée « Divers »). Apport et remise au coffre : même écran. **Caisse → Tout** liste les mouvements et permet d'en annuler un.
- Dépense détaillée : **Dépenses → Nouvelle dépense**, choisissez la catégorie, et prenez le reçu en photo.

### Finir la journée : clôturer
1. **Caisse → Clôturer**. Comptez les espèces réelles.
2. L'écart avec le théorique s'affiche. Au-delà du seuil, une justification est demandée et le gérant devra valider.
3. Indiquez le fond laissé pour demain. Imprimez le ticket si besoin.

---

## Gérant de site

Tout ce que fait le caissier, plus :
- **Tableau de bord** : chiffres du site en temps réel, caisses ouvertes, commandes à suivre, stock faible.
- **Comptabilité** : trois bilans — **Semaine**, **Mois**, **Année** (flèches pour changer de période) : recettes, charges, bénéfice net, marge ; une carte par caisse (recettes, dépenses, stock utilisé, commandes) ; charges hors caisse ; graphique d'évolution ; détail par jour ou par mois (recettes, salaires, dépenses + charges, total charges, bénéfice net, marge).
- **Valider les clôtures** avec écart (notification + carte « clôture à valider »).
- **Stock** : entrées (avec n° de bon de livraison), sorties, transferts entre dépôts, inventaires, seuils d'alerte.
- **Rapports** : jour, semaine, mois ou dates libres ; par caisse ou par utilisateur ; **Exporter en PDF**.
- **Comptabilité** de son site (voir ci-dessous).
- **Caisses** : créer une caisse, fixer le plafond d'espèces et le seuil d'écart, affecter les caissiers.

---

## Administrateur

- **Utilisateurs** : créer les comptes (mot de passe provisoire à changer à la première connexion), rôles, site, désactivation.
- **Sites et dépôts** : chaque site a ses mentions de facture (adresse, NINEA, RCCM, pied de page), sa TVA (désactivée par défaut) et sa numérotation propre.
- **Catalogue** : catégories, prestations (à l'unité, au lot, au m²), prix client / revendeur / coût de revient, options.
- **Catégories de dépense** et leur compte comptable.
- **Comptabilité** (tous les sites) :
  - **Compte de résultat** : prestations − charges = résultat (PDF).
  - **Trésorerie** : soldes par compte (caisse, Wave, Orange Money, banque).
  - **Balance** et **Journal** : à exporter en CSV pour le cabinet comptable.
- **Journal des opérations** : qui a fait quoi, quand (prix modifiés, annulations, validations…).

---

## Questions fréquentes

- **J'ai oublié mon mot de passe** : l'administrateur vous attribue un mot de passe provisoire.
- **Le bouton Encaisser n'apparaît pas** : ouvrez d'abord votre caisse.
- **Je ne peux plus annuler un paiement** : la caisse où il a été encaissé est clôturée ; faites un remboursement ou voyez le gérant.
- **Le lien WhatsApp ne s'ouvre plus** : les liens expirent après 60 jours ; renvoyez-le depuis la fiche de la commande.
