# Sprint 2 — Cycle de caisse : ouverture, mouvements, clôture

**Objectif :** un caissier ouvre sa caisse avec un fond, enregistre les mouvements de la journée, compte ses espèces et clôture ; l'administrateur ou le gérant valide les écarts.

**Démo :** Awa ouvre « Caisse 1 » avec 25 000 F, encaisse 35 000 F en espèces et 20 000 F par Wave, paie 6 000 F de transport, clôture en comptant 52 000 F → écart −2 000 F justifié → le gérant valide.

## User stories

| ID    | Story                                                                                      | Pts | Critères d'acceptation                                                                                                                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------ | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S2-01 | En tant que caissier, j'ouvre une caisse qui m'est affectée en déclarant le fond de caisse | 8   | Comptage par coupure (billets et pièces FCFA) ou montant global ; fond proposé = fond laissé à la dernière clôture ; une seule session ouverte par caisse **et** par personne (garanti par index unique) ; caisse inactive refusée |
| S2-02 | Je vois en temps réel les espèces théoriques et l'encaissé par mode de paiement            | 5   | Théorique = fond + entrées espèces − sorties espèces, recalculé côté serveur ; jauge du plafond d'espèces                                                                                                                          |
| S2-03 | J'enregistre un encaissement, un apport, un retrait (remise au coffre) ou une dépense      | 8   | Montant entier > 0 ; motif obligatoire hors encaissement ; un retrait ou une dépense en espèces ne peut pas dépasser les espèces théoriques ; aucune écriture sur une session clôturée                                             |
| S2-04 | J'annule un mouvement par contre-passation motivée                                         | 3   | Le mouvement d'origine n'est jamais supprimé ; une contre-écriture de sens opposé est créée ; un mouvement ne s'annule qu'une fois                                                                                                 |
| S2-05 | Je clôture : je compte mes espèces, je vois l'écart, je justifie si besoin                 | 8   | Écart = réel − théorique ; justification obligatoire si l'écart dépasse le seuil de la caisse ; fond laissé ≤ espèces comptées ; session `VALIDEE` automatiquement si l'écart est dans le seuil, sinon `CLOTUREE` (à valider)      |
| S2-06 | En tant qu'admin ou gérant, je consulte les sessions et je valide les clôtures en écart    | 3   | Liste filtrable (caisse, statut, période) ; gérant limité à son site ; validation tracée dans le journal                                                                                                                           |
| S2-07 | J'imprime le ticket de clôture                                                             | 2   | Page imprimable (format ticket 80 mm et A4) : fond, détail par mode, mouvements, comptage, écart, signatures                                                                                                                       |

## Règles de calcul (côté serveur uniquement)

- Chaque mouvement porte un **sens** (+1 entrée, −1 sortie), un montant positif et un mode de paiement ; `est_especes` est copié du mode pour des sommes rapides.
- **Espèces théoriques** = fond initial + Σ(sens × montant) des mouvements en espèces (annulations comprises).
- **Encaissé par mode** = Σ(sens × montant) des encaissements et de leurs annulations, groupé par mode.
- Annulation = nouveau mouvement `ANNULATION`, sens opposé, même mode, lien `mouvement_annule_id` ; l'original reçoit `annule = true`.

## Décisions techniques

- Unicité « une session ouverte » : colonnes `caisse_ouverte_id` et `user_ouvert_id` remplies uniquement quand `statut = OUVERTE`, chacune avec un index unique (fonctionne sur MySQL et SQLite, les NULL ne se gênent pas).
- Clôture dans une transaction avec verrou sur la session (`SELECT … FOR UPDATE` sous MySQL).
- Coupures FCFA : billets 10 000, 5 000, 2 000, 1 000, 500 ; pièces 500, 250, 200, 100, 50, 25, 10, 5.
- Modes de paiement initiaux : Espèces, Wave, Orange Money, Free Money, Carte, Chèque, Virement.
- Ticket : page HTML imprimable (le moteur PDF commun arrive avec la facturation au sprint 7).
- Les encaissements liés aux commandes arriveront au sprint 6 ; en attendant, l'encaissement « libre » (référence + mode) permet d'utiliser la caisse dès maintenant.
