const { Op } = require('sequelize');
const { parseFCFA } = require('../utils/money');

const db = () => require('../models');

class CatalogueError extends Error {
  constructor(errors) {
    super('Catalogue invalide');
    this.errors = errors;
  }
}

/** « Sac noir importé » + « GM » -> « SAC-NOIR-IMPORTE-GM » (40 caractères max). */
function slugReference(...parts) {
  return parts
    .filter(Boolean)
    .join('-')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
}

async function referenceUnique(base, transaction, excludeId = null) {
  const { Variante } = db();
  let ref = base || 'ART';
  for (let i = 2; ; i++) {
    const where = { reference: ref };
    if (excludeId) where.id = { [Op.ne]: excludeId };
    if (!(await Variante.findOne({ where, transaction }))) return ref;
    ref = `${base}-${i}`;
  }
}

const rows = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const optionalAmount = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : parseFCFA(v));
// Une case à cocher précédée d'un champ caché « off » arrive en tableau ['off', 'on'] : la dernière valeur l'emporte.
const lastValue = (v) => (Array.isArray(v) ? v[v.length - 1] : v);
const isOn = (v) => {
  const x = lastValue(v);
  return x === true || ['on', '1', 'true'].includes(String(x));
};

/** Valide le formulaire complet d'une prestation (champs + lignes de variantes et d'options). */
function lireFormulaire(body) {
  const errors = {};
  const nom = String(body.nom || '').trim();
  if (!nom) errors.nom = 'Nom obligatoire';
  if (nom.length > 120) errors.nom = '120 caractères maximum';
  const categorieId = Number.parseInt(body.categorieId, 10);
  if (!categorieId) errors.categorieId = 'Choisissez une catégorie';
  const modeTarif = ['UNITE', 'LOT', 'M2'].includes(body.modeTarif) ? body.modeTarif : null;
  if (!modeTarif) errors.modeTarif = 'Mode de tarification invalide';
  const unite = String(body.unite || '').trim() || (modeTarif === 'M2' ? 'm²' : modeTarif === 'LOT' ? 'lot' : 'pièce');
  const quantiteLot = body.quantiteLot ? Number.parseInt(body.quantiteLot, 10) : null;
  if (body.quantiteLot && (!Number.isInteger(quantiteLot) || quantiteLot <= 0))
    errors.quantiteLot = 'Nombre entier positif';

  const variantes = [];
  rows(body.variantes).forEach((r, i) => {
    const id = Number.parseInt(r.id, 10) || null;
    const libelle = String(r.libelle || '').trim();
    const vide = !id && !libelle && !String(r.prixClient || '').trim();
    if (vide) return;
    const prixClient = parseFCFA(r.prixClient);
    const prixRevendeur = optionalAmount(r.prixRevendeur);
    const coutRevient = optionalAmount(r.coutRevient);
    if (prixClient === null || prixClient < 0) errors[`variantes.${i}.prixClient`] = 'Prix client invalide';
    if (prixRevendeur !== null && prixRevendeur < 0) errors[`variantes.${i}.prixRevendeur`] = 'Prix invalide';
    if (coutRevient !== null && coutRevient < 0) errors[`variantes.${i}.coutRevient`] = 'Coût invalide';
    if (Number.isNaN(prixRevendeur)) errors[`variantes.${i}.prixRevendeur`] = 'Prix invalide';
    variantes.push({
      id,
      libelle: libelle || 'Standard',
      reference:
        String(r.reference || '')
          .trim()
          .toUpperCase()
          .slice(0, 40) || null,
      prixClient,
      prixRevendeur: prixRevendeur === undefined ? null : prixRevendeur,
      coutRevient: coutRevient === undefined ? null : coutRevient,
      actif: !isOn(r.retirer),
      ordre: i,
    });
  });
  if (!variantes.some((v) => v.actif)) errors.variantes = 'Au moins une variante active est nécessaire';

  const options = [];
  rows(body.options).forEach((r, i) => {
    const id = Number.parseInt(r.id, 10) || null;
    const libelle = String(r.libelle || '').trim();
    if (!id && !libelle) return;
    if (!libelle) errors[`options.${i}.libelle`] = 'Libellé obligatoire';
    const supplementClient = parseFCFA(r.supplementClient || '0');
    const supplementRevendeur = optionalAmount(r.supplementRevendeur);
    if (supplementClient === null || supplementClient < 0) errors[`options.${i}.supplementClient`] = 'Montant invalide';
    options.push({ id, libelle, supplementClient, supplementRevendeur, actif: !isOn(r.retirer) });
  });

  if (Object.keys(errors).length) throw new CatalogueError(errors);
  return {
    produit: {
      nom,
      categorieId,
      modeTarif,
      unite: unite.slice(0, 30),
      quantiteLot: modeTarif === 'LOT' ? quantiteLot : null,
      description: String(body.description || '').trim() || null,
      suiviStock: isOn(body.suiviStock),
      actif: body.actif === undefined ? true : isOn(body.actif),
    },
    variantes,
    options,
  };
}

/** Crée ou met à jour une prestation avec ses variantes et options (une variante n'est jamais supprimée). */
async function enregistrer(produitExistant, data) {
  const { sequelize, Produit, Variante, OptionProduit, Categorie } = db();
  if (!(await Categorie.findByPk(data.produit.categorieId)))
    throw new CatalogueError({ categorieId: 'Catégorie inconnue' });

  return sequelize.transaction(async (transaction) => {
    const produit = produitExistant
      ? await produitExistant.update(data.produit, { transaction })
      : await Produit.create(data.produit, { transaction });

    for (const v of data.variantes) {
      const existing = v.id
        ? await Variante.findOne({ where: { id: v.id, produitId: produit.id }, transaction })
        : null;
      const base = v.reference || slugReference(produit.nom, v.libelle === 'Standard' ? '' : v.libelle);
      const reference = await referenceUnique(base, transaction, existing ? existing.id : null);
      const fields = { ...v, reference, produitId: produit.id };
      delete fields.id;
      if (existing) await existing.update(fields, { transaction });
      else await Variante.create(fields, { transaction });
    }
    for (const o of data.options) {
      const existing = o.id
        ? await OptionProduit.findOne({ where: { id: o.id, produitId: produit.id }, transaction })
        : null;
      const fields = { ...o, produitId: produit.id };
      delete fields.id;
      if (existing) await existing.update(fields, { transaction });
      else await OptionProduit.create(fields, { transaction });
    }
    return produit;
  });
}

/** Catalogue filtré, regroupé par catégorie. */
async function rechercher({ q = '', categorieId = null, inclureInactifs = false } = {}) {
  const { Categorie, Produit, Variante, OptionProduit } = db();
  const whereProduit = inclureInactifs ? {} : { actif: true };
  if (categorieId) whereProduit.categorieId = categorieId;
  const like = q ? { [Op.like]: `%${q.trim()}%` } : null;
  if (like) {
    whereProduit[Op.or] = [{ nom: like }, { '$variantes.libelle$': like }, { '$variantes.reference$': like }];
  }
  const produits = await Produit.findAll({
    where: whereProduit,
    include: [
      { model: Categorie, as: 'categorie', where: inclureInactifs ? {} : { actif: true } },
      { model: Variante, as: 'variantes', required: false, where: inclureInactifs ? {} : { actif: true } },
      { model: OptionProduit, as: 'options', required: false, where: inclureInactifs ? {} : { actif: true } },
    ],
    order: [
      [{ model: Categorie, as: 'categorie' }, 'ordre', 'ASC'],
      ['nom', 'ASC'],
      [{ model: Variante, as: 'variantes' }, 'ordre', 'ASC'],
    ],
  });
  const groupes = new Map();
  for (const p of produits) {
    if (!groupes.has(p.categorieId)) groupes.set(p.categorieId, { categorie: p.categorie, produits: [] });
    groupes.get(p.categorieId).produits.push(p);
  }
  return [...groupes.values()];
}

module.exports = { CatalogueError, slugReference, lireFormulaire, enregistrer, rechercher };
