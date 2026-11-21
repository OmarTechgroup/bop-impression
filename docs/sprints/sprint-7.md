# Sprint 7 — Facturation automatique et notifications

**Objectif :** émettre devis, factures et reçus en PDF numérotés par site, les télécharger ou les partager par WhatsApp en un geste ; prévenir l'équipe des événements importants (notifications dans l'application et push FCM).

**Démo :** Awa émet le devis DEV-SP-2026-00001 et l'envoie par WhatsApp au client (lien sécurisé). À l'acompte, le reçu REC-SP-2026-00001 et la facture FAC-SP-2026-00001 sont créés automatiquement. Le gérant reçoit une notification quand une caisse est clôturée avec un écart, et quand un article passe sous son seuil.

## User stories

| ID    | Story                                                    | Pts | Critères d'acceptation                                                                                                                                               |
| ----- | -------------------------------------------------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S7-01 | J'émets un devis depuis une commande en cours            | 3   | Numéro `DEV-<site>-<année>-<n°>` sans trou ; contenu figé à l'émission (lignes, client, totaux, mentions du site)                                                   |
| S7-02 | La facture est émise automatiquement                     | 5   | Au premier encaissement ou à la livraison ; réémise (nouveau numéro, l'ancienne annulée et référencée) si le total change ; émission manuelle possible               |
| S7-03 | Un reçu est émis à chaque encaissement                   | 2   | `REC-…` : montant, mode, payé cumulé, reste ; annulé si le paiement est annulé                                                                                        |
| S7-04 | Je télécharge le PDF                                     | 5   | A4 avec logo, mentions du site (adresse, NINEA, RCCM, pied de page), TVA détaillée si activée sur le site ; « ANNULÉ » en filigrane                                   |
| S7-05 | Je partage par WhatsApp                                  | 3   | Lien public signé (jeton aléatoire, 60 jours) ; bouton WhatsApp (`wa.me`, numéro du client) et partage natif du téléphone (Web Share) avec le PDF                   |
| S7-06 | Je retrouve les documents                                | 2   | Liste filtrable (type, site, période, n°, client) avec la même portée que les commandes                                                                              |
| S7-07 | Je reçois des notifications                              | 5   | Centre de notifications (cloche + compteur) ; push FCM si Firebase est configuré et autorisé sur l'appareil ; événements : commande prête, écart de caisse, stock bas |

## Décisions

- Le PDF est régénéré à la demande à partir de l'instantané figé du document : rien à stocker, rendu identique à chaque téléchargement.
- Les prix sont TTC. Si la TVA est activée sur le site, le document affiche HT, TVA et TTC (calculés à partir du TTC).
- Sans configuration Firebase, les notifications restent dans l'application ; la page n'affiche pas le bouton « Activer les notifications ».
- Bibliothèque PDF : `pdfkit` (pas de navigateur sans tête à installer sur le VPS).
