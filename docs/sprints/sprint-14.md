# Sprint 14 — Interface « employé de machine » et comptabilité en bilans

**Contexte métier (précisé par le client) :** il n'y a pas de caissier dédié. Chaque **machine** a sa caisse ; l'**employé** qui y travaille encaisse lui-même, puis chaque **samedi** il fait le rapport de sa semaine et **verse l'argent**. L'attribution d'une caisse à un employé (Administration → Caisses) reste inchangée.

## User stories

| ID     | Story | Pts | Critères d'acceptation |
| ------ | ----- | --- | ---------------------- |
| S14-01 | L'employé ne voit que son poste | 3 | Rôle affiché « Employé » ; pas de tableau de bord (stock faible, caisses en direct, revenus, dépenses, bénéfice) : l'accueil ouvre sa caisse ; pas de rapports globaux ni de stock dans son menu ; ses commandes, clients et dépenses restent accessibles |
| S14-02 | Rapport de la semaine de l'employé | 5 | `/caisse/semaine` : semaine du lundi au dimanche (navigation semaine précédente / suivante) ; recettes par jour et par mode, dépenses, versements déjà faits, espèces à verser ; commandes de la semaine et reste à encaisser ; bouton « Enregistrer le versement » (sortie d'espèces « Versement de la semaine ») ; impression |
| S14-03 | Comptabilité en trois bilans | 8 | Onglets **Bilan de la semaine**, **Bilan du mois**, **Bilan de l'année** (période navigable) ; KPI : recettes, charges totales, bénéfice net, marge % ; carte par caisse : recettes, dépenses payées depuis la caisse, stock utilisé (quantité et valeur), commandes ; carte « charges hors caisse » |
| S14-04 | Évolution et détail par période | 5 | Graphique d'évolution (recettes, charges + dépenses, bénéfice) : par jour pour la semaine et le mois, par mois pour l'année ; tableau détaillé dessous : recettes, salaires, dépenses + charges, total charges, bénéfice net, marge % ; ligne de total |
| S14-05 | Documents pour le comptable | 1 | Journal, balance (CSV) et compte de résultat (PDF) restent disponibles dans une section « Pour le comptable », avec le détail SYSCOHADA |

**Total : 22 points.**

## Définitions (bilans)

- **Recettes** = argent réellement encaissé dans les caisses (encaissements − remboursements), par date d'encaissement.
- **Salaires** = dépenses de la catégorie « Salaires et primes ».
- **Dépenses + charges** = toutes les autres dépenses (loyer, électricité, consommables, transport…), payées en caisse ou hors caisse.
- **Total charges** = salaires + dépenses et charges. **Bénéfice net** = recettes − total charges. **Marge** = bénéfice net / recettes.
- **Stock utilisé** = articles sortis du stock à la livraison des commandes de la caisse, valorisés au coût de revient (à défaut, dernier coût d'achat). Information de suivi : les achats de stock sont déjà comptés dans les dépenses, il n'est donc pas ajouté aux charges (pas de double comptage).
