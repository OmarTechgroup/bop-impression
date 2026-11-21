/**
 * Grille de prix BOP Impression (PDF « tableau de prix des produits bop impression », novembre 2026).
 * [libellé variante, prix client, prix revendeur]. Montants en FCFA.
 * La quantité par lot n'est pas indiquée dans la grille : à compléter dans l'application.
 */
const COULEUR = [{ libelle: 'Couleur', supplementClient: 2000, supplementRevendeur: 2000 }];
const RECTO_VERSO = [{ libelle: 'Recto/verso', supplementClient: 2000, supplementRevendeur: 2000 }];

module.exports = [
  {
    categorie: 'Sacs & emballages',
    produits: [
      {
        nom: 'Sac noir',
        modeTarif: 'LOT',
        unite: 'lot',
        options: COULEUR,
        variantes: [
          ['GM', 45000, 35000],
          ['MM', 35000, 25000],
          ['Taille mariage', 30000, 20000],
          ['PM', 25000, 18000],
          ['Mini PM', 20000, 16000],
        ],
      },
      {
        nom: 'Sac noir importé',
        modeTarif: 'LOT',
        unite: 'lot',
        options: COULEUR,
        variantes: [
          ['GM', 55000, 42000],
          ['MM', 45000, 35000],
          ['PM', 35000, 27500],
        ],
      },
      {
        nom: 'Sac blanc',
        modeTarif: 'LOT',
        unite: 'lot',
        options: COULEUR,
        variantes: [
          ['GM', 45000, 32000],
          ['MM', 35000, 22000],
          ['Mini PM', 20000, 14000],
        ],
      },
      { nom: 'Sac carton blanc', modeTarif: 'LOT', unite: 'lot', options: COULEUR, variantes: [['PM', 25000, 17000]] },
      {
        nom: 'Sac blanc importé',
        modeTarif: 'LOT',
        unite: 'lot',
        options: COULEUR,
        variantes: [
          ['GM', 55000, 37500],
          ['MM', 45000, 32500],
          ['PM', 35000, 25000],
        ],
      },
      {
        nom: 'Sac mariage',
        modeTarif: 'LOT',
        unite: 'lot',
        options: COULEUR,
        variantes: [
          ['Standard', 23000, 17000],
          ['Marbré', 35000, 30000],
        ],
      },
      {
        nom: 'Sac biodégradable',
        modeTarif: 'LOT',
        unite: 'lot',
        options: COULEUR,
        variantes: [
          ['GM+ (60/50)', 35000, 28000],
          ['GM (50/40)', 25000, 17000],
          ['MM (40/30)', 20000, 15000],
          ['PM (35/25)', 18000, 12000],
        ],
      },
      {
        nom: 'Sachet plastique',
        modeTarif: 'LOT',
        unite: 'lot',
        options: COULEUR,
        variantes: [
          ['GM', 15000, 11000],
          ['PM', 12500, 9000],
        ],
      },
      { nom: 'Tote bag', modeTarif: 'UNITE', unite: 'pièce', variantes: [['Standard', 4000, 2500]] },
    ],
  },
  {
    categorie: 'Imprimés papier',
    produits: [
      {
        nom: 'Étiquettes cartes',
        modeTarif: 'LOT',
        unite: 'lot',
        options: RECTO_VERSO,
        variantes: [['Standard', 15000, 8500]],
      },
      { nom: 'Étiquettes ruban tissu', modeTarif: 'LOT', unite: 'lot', variantes: [['Standard', 10000, 5000]] },
      {
        nom: 'Cartes de visite',
        modeTarif: 'LOT',
        unite: 'lot',
        variantes: [
          ['Simple', 8000, 5000],
          ['Mat ou brillant', 10000, 6000],
          ['Sablé ou 3D', 12000, 8000],
        ],
      },
      {
        nom: 'Flyers',
        modeTarif: 'LOT',
        unite: 'lot',
        variantes: [
          ['A5', 15000, 8000],
          ['A4', 30000, 15000],
          ['A3', 70000, 50000],
        ],
      },
      { nom: 'Carte ouverte A4, fermée A5', modeTarif: 'LOT', unite: 'lot', variantes: [['Standard', 80000, 60000]] },
      {
        nom: 'Plaquette ouverte A3, fermée A4',
        modeTarif: 'LOT',
        unite: 'lot',
        variantes: [['Standard', 150000, 120000]],
      },
      {
        nom: 'Carnet de factures',
        modeTarif: 'LOT',
        unite: 'lot',
        variantes: [
          ['Simple', 15000, 10000],
          ['Couleur', 30000, 20000],
        ],
      },
      { nom: 'Bloc-notes', modeTarif: 'UNITE', unite: 'pièce', variantes: [['Standard', 2500, 1500]] },
      { nom: 'Agenda', modeTarif: 'UNITE', unite: 'pièce', variantes: [['Standard', 10000, 7000]] },
    ],
  },
  {
    categorie: 'Textile',
    produits: [
      {
        nom: 'Impression sérigraphie (t-shirt)',
        modeTarif: 'UNITE',
        unite: 'pièce',
        variantes: [['Standard', 2000, 1700]],
      },
      { nom: 'Impression DTF (t-shirt)', modeTarif: 'UNITE', unite: 'pièce', variantes: [['Standard', 3000, 2500]] },
      {
        nom: 'T-shirt (support)',
        modeTarif: 'UNITE',
        unite: 'pièce',
        suiviStock: true,
        variantes: [['Standard', 1500, 1500]],
      },
      {
        nom: 'Polo Lacoste (support)',
        modeTarif: 'UNITE',
        unite: 'pièce',
        suiviStock: true,
        variantes: [['Standard', 2250, 2250]],
      },
      { nom: 'Casquette', modeTarif: 'UNITE', unite: 'pièce', suiviStock: true, variantes: [['Standard', 1250, 900]] },
    ],
  },
  {
    categorie: 'Objets personnalisés',
    produits: [
      { nom: 'Carte PVC', modeTarif: 'UNITE', unite: 'pièce', variantes: [['Standard', 1000, 800]] },
      { nom: 'UV DTF', modeTarif: 'UNITE', unite: 'feuille A3', variantes: [['Format A3', 7000, 5000]] },
      { nom: 'Porte-clés', modeTarif: 'UNITE', unite: 'pièce', variantes: [['Standard', 1500, 900]] },
      { nom: 'Clé USB', modeTarif: 'UNITE', unite: 'pièce', suiviStock: true, variantes: [['Standard', 5000, 3500]] },
      { nom: 'Mug', modeTarif: 'UNITE', unite: 'pièce', suiviStock: true, variantes: [['Standard', 1500, 1000]] },
      { nom: 'Badge', modeTarif: 'UNITE', unite: 'pièce', variantes: [['Standard', 1000, 800]] },
    ],
  },
  {
    categorie: 'Grand format',
    produits: [
      // Prix au m² absent de la grille : créé désactivé, à compléter par l'administrateur.
      { nom: 'Bâche imprimée', modeTarif: 'M2', unite: 'm²', actif: false, variantes: [['Standard', 0, null]] },
    ],
  },
];
