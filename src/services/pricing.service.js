/**
 * Moteur de prix (commandes, devis, factures). Fonctions pures, montants entiers FCFA.
 *
 *   UNITE / LOT : total = quantité × (prix unitaire + options)
 *   M2          : surface = largeur × hauteur (en m) ; total = surface × quantité × prix au m² + options × quantité
 */

const TYPES_CLIENT = Object.freeze({ PARTICULIER: 'PARTICULIER', REVENDEUR: 'REVENDEUR' });

/** Prix de base d'une variante selon le type de client (prix revendeur vide = prix client). */
function prixDeBase(variante, typeClient = TYPES_CLIENT.PARTICULIER) {
  if (
    typeClient === TYPES_CLIENT.REVENDEUR &&
    variante.prixRevendeur !== null &&
    variante.prixRevendeur !== undefined
  ) {
    return variante.prixRevendeur;
  }
  return variante.prixClient;
}

function supplementOption(option, typeClient = TYPES_CLIENT.PARTICULIER) {
  if (
    typeClient === TYPES_CLIENT.REVENDEUR &&
    option.supplementRevendeur !== null &&
    option.supplementRevendeur !== undefined
  ) {
    return option.supplementRevendeur;
  }
  return option.supplementClient;
}

const toNumber = (v) => {
  const n = Number(
    String(v ?? '')
      .replace(/\s/g, '')
      .replace(',', '.'),
  );
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Calcule une ligne.
 * @param {object} p
 * @param {'UNITE'|'LOT'|'M2'} p.modeTarif
 * @param {number} p.prixUnitaire  prix pratiqué (par unité, lot ou m²)
 * @param {number} p.quantite      nombre d'unités, de lots ou d'exemplaires
 * @param {number} [p.largeur]     M2 uniquement
 * @param {number} [p.hauteur]     M2 uniquement
 * @param {'m'|'cm'} [p.uniteMesure='m']
 * @param {number[]} [p.supplements] suppléments d'options, par unité vendue
 * @returns {{surface: number|null, montantBase: number, montantOptions: number, total: number}}
 */
function calculerLigne({ modeTarif, prixUnitaire, quantite, largeur, hauteur, uniteMesure = 'm', supplements = [] }) {
  const qte = toNumber(quantite);
  const prix = toNumber(prixUnitaire);
  if (!Number.isFinite(qte) || qte <= 0) throw new RangeError('Quantité invalide');
  if (!Number.isFinite(prix) || prix < 0) throw new RangeError('Prix invalide');
  const optionsParUnite = supplements.reduce((s, x) => s + (Number(x) || 0), 0);

  let surface = null;
  let montantBase;
  if (modeTarif === 'M2') {
    const facteur = uniteMesure === 'cm' ? 0.01 : 1;
    const l = toNumber(largeur) * facteur;
    const h = toNumber(hauteur) * facteur;
    if (!Number.isFinite(l) || !Number.isFinite(h) || l <= 0 || h <= 0) throw new RangeError('Dimensions invalides');
    surface = Math.round(l * h * 10000) / 10000; // m², 4 décimales
    montantBase = Math.round(surface * qte * prix);
  } else {
    montantBase = Math.round(qte * prix);
  }
  const montantOptions = Math.round(optionsParUnite * qte);
  return { surface, montantBase, montantOptions, total: montantBase + montantOptions };
}

module.exports = { TYPES_CLIENT, prixDeBase, supplementOption, calculerLigne };
