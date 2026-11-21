# Sprint 11 — Données de démo et conformité mobile aux maquettes

**Objectif :** pouvoir tester l'application avec des données réalistes, puis rendre les 4 écrans mobiles du caissier conformes aux maquettes validées (caisse, nouvelle commande, paiement, clôture). Les règles métier ne changent pas : seule l'interface est reprise, et la version ordinateur reste utilisable.

Référence : maquettes « Mobile · caissier » (canvas *Maquettes AdaPub Gestion*), écrans 390 × 844.

## User stories

| ID     | Story                                                              | Pts | Critères d'acceptation |
| ------ | ------------------------------------------------------------------ | --- | ---------------------- |
| S11-01 | Je dispose de données de démo pour tester                          | 3   | `npm run db:demo` crée 2 sites, 2 gérants, 3 caissiers, ~30 clients et 30 jours d'activité (commandes, acomptes, soldes, livraisons, annulations, dépenses, clôtures avec écarts, stock) par les vrais services ; refusé en production et si déjà fait ; comptes et mot de passe affichés |
| S11-02 | L'en-tête mobile suit la maquette                                  | 3   | Écran principal : un seul en-tête bleu marine (logo, « Bonjour <prénom> », contexte, cloche) ; écrans secondaires (nouvelle commande, paiement, clôture) : en-tête blanc avec retour, titre et sous-titre ; plus de double en-tête |
| S11-03 | Le menu du bas suit la maquette                                    | 3   | Caissier : Caisse · Commandes · **+** · Clients · Plus ; gérant et administrateur : Accueil · Commandes · **+** · Caisse · Plus ; « Plus » ouvre une page listant tous les modules autorisés, le compte et la déconnexion |
| S11-04 | L'écran de caisse est celui de la maquette                         | 5   | Carte « Espèces en caisse » (fond, + espèces, − dépenses, jauge du plafond) ; 4 actions rondes Encaisser · Dépense · Devis · Clôturer ; carte « À livrer aujourd'hui » (mes commandes à livrer jusqu'à aujourd'hui, reste à payer) ; « Derniers mouvements » (5) + lien « Tout » ; le formulaire de mouvement passe sur sa propre page |
| S11-05 | La nouvelle commande est celle de la maquette                      | 8   | Indicateur d'étapes Client · Articles · Paiement qui avance au remplissage ; client choisi affiché en carte (tarif appliqué, « Changer ») ; ligne m² : bascule m / cm, largeur, hauteur, aperçu du format, quantité − / +, prix au m² et bandeau « surface × quantité × prix = total » ; bloc acompte orange ; pied fixe « Total » + **« Reste »** + Valider |
| S11-06 | Le paiement a son écran dédié                                      | 5   | `/commandes/:id/paiement` : anneau « % payé », total / déjà payé / reste ; montant pré-rempli au reste ; boutons Solder tout · 50 % · 10 000 ; modes en grandes cartes ; historique en frise avec lien vers chaque reçu ; bouton fixe « Encaisser X F en <mode> », Voir la facture, WhatsApp |
| S11-07 | La clôture est celle de la maquette                                | 3   | Comptage − / + par coupure (existant) ; carte Théorique / Compté / Écart mise à jour en direct (rouge si écart, vert si juste) ; justification affichée et exigée seulement au-delà du seuil ; bouton fixe « Clôturer la caisse » + rappel du fond laissé |
| S11-08 | Les écrans sont vérifiés visuellement                              | 3   | Captures 390 × 844 des 4 écrans avec les données de démo (navigateur sans interface), comparées aux maquettes ; écarts restants listés |

**Total : 33 points.**

## Décisions

- Les données de démo passent par les services (pas d'insertion SQL directe) puis sont datées jour par jour : numéros, écritures de caisse, stock, documents et comptabilité restent cohérents entre eux. Mot de passe commun `Demo-2026!`, comptes en `@demo.bop.sn`.
- Le menu du bas dépend du rôle : la maquette décrit le caissier ; le gérant et l'administrateur gardent l'Accueil (tableau de bord), qui n'existait pas dans la maquette.
- Bouton « Devis » de l'écran de caisse : ouvre une nouvelle commande ; le devis s'émet depuis la commande (pas de second circuit de saisie).
- Un seul jeu d'écrans responsive : la mise en page de la maquette s'applique au téléphone et s'élargit en colonnes sur ordinateur.
- Captures (S11-08) avec `puppeteer-core` et le navigateur Chromium déjà installé sur le poste (outil de développement uniquement, aucune dépendance en production).

## Hors périmètre

- Écran « Facture A4 » : déjà conforme (PDF), vérifié au sprint 7.
- Tableau de bord ordinateur : déjà repris de la maquette au sprint 8.
