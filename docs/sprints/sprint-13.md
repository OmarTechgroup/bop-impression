# Sprint 13 — Refonte UX/UI : sobre, professionnelle, accessible

**Objectif :** une interface plus nette et plus agréable, sans changer les écrans ni les règles métier : moins de traits et de bordures, une hiérarchie visuelle claire, des composants cohérents, une accessibilité vérifiée (contraste, focus, cibles tactiles).

Constat (captures 1280 px et 390 px de tous les écrans, données de démo) :
- rayures orange dans les cartes (tableau de bord, caisse, connexion) et sous le logo ;
- bordures partout, cartes dans des cartes, lignes de séparation fortes ;
- chiffres coupés sur deux lignes (« 222 / 800 ») dans le tableau de bord ;
- fiche commande qui déborde sur téléphone ; titre « Bonjour » en double sur l'accueil mobile ;
- filtres repliés peu lisibles (triangle système), liens retour en texte brut, deux boutons primaires côte à côte.

## User stories

| ID     | Story | Pts | Critères d'acceptation |
| ------ | ----- | --- | ---------------------- |
| S13-01 | Système visuel unifié | 5 | Cartes sans bordure avec ombre douce ; tuiles internes en fond gris clair (pas de carte dans la carte) ; séparateurs très légers ; boutons, champs, badges, tableaux et onglets harmonisés ; aucune grille ne déborde sur téléphone |
| S13-02 | Plus de rayures | 1 | Motif rayé retiré des cartes, en-têtes, menu et page de connexion ; la marque reste portée par le logo et les couleurs |
| S13-03 | Hiérarchie et lisibilité | 3 | Chiffres clés jamais coupés ; un seul bouton principal par zone ; lien retour en bouton ; filtres repliables avec icône et nombre de filtres actifs ; états vides illustrés |
| S13-04 | Accessibilité | 3 | Contraste AA (texte ≥ 4,5:1) ; focus visible sur tous les contrôles (anneau de marque) ; cibles ≥ 44 px ; `prefers-reduced-motion` respecté ; libellés de formulaires conservés |
| S13-05 | Vérification visuelle | 2 | Captures avant / après de tous les écrans (ordinateur et téléphone) ; aucun débordement horizontal |
| S13-06 | Tableaux de bord et graphiques animés | 3 | Les cartes apparaissent en cascade ; les grands chiffres défilent jusqu'à leur valeur ; les barres montent, la courbe se trace, les jauges et l'anneau « % payé » se remplissent quand ils arrivent à l'écran ; infobulle au survol ou au toucher d'une colonne ; rien ne bouge si l'appareil demande moins d'animations ; valeurs finales présentes dans le HTML (sans JavaScript) |

**Total : 17 points.**

## Décisions

- Les changements passent d'abord par les composants partagés (`card`, `btn-*`, `badge`, champs, tableaux) pour s'appliquer partout d'un coup ; les vues ne sont retouchées que là où la structure pose problème.
- Ombre de carte très légère et teintée bleu nuit (pas de gris neutre), coins arrondis 16 px, fond d'application gris-bleu clair.
