const { Op, UniqueConstraintError } = require('sequelize');
const { MouvementStock, Transfert, Inventaire, Depot, Site, Variante, Produit, User, Composant } = require('../models');
const stock = require('../services/stock.service');
const { paginer, lirePage } = require('../utils/pagination');
const audit = require('../services/audit.service');
const { can, isGlobal } = require('../config/permissions');

const { StockError } = stock;

const TYPE_LABELS = {
  ENTREE: 'Entrée',
  SORTIE: 'Sortie',
  TRANSFERT_SORTIE: 'Transfert envoyé',
  TRANSFERT_ENTREE: 'Transfert reçu',
  INVENTAIRE: 'Ajustement inventaire',
  VENTE: 'Vente',
  RETOUR_VENTE: 'Retour / annulation de vente',
};

function fail(err, req, res, back) {
  if (!(err instanceof StockError)) throw err;
  if (err.status === 404) return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  req.flash('error', err.message);
  return res.redirect(back);
}

/** Dépôt sélectionné (paramètre, sinon le principal accessible). */
async function choisirDepot(req) {
  const depots = await stock.depotsAccessibles(req.user);
  const wanted = Number(req.query.depotId || req.body?.depotId) || null;
  const depot = depots.find((d) => d.id === wanted) || depots.find((d) => d.estPrincipal) || depots[0] || null;
  return { depots, depot };
}

async function index(req, res) {
  const { depots, depot } = await choisirDepot(req);
  const q = String(req.query.q || '').slice(0, 80);
  // État : alertes (à réapprovisionner), rupture, ok ; « alertes=1 » reste accepté (anciens liens).
  const etat = ['alertes', 'rupture', 'ok'].includes(req.query.etat)
    ? req.query.etat
    : req.query.alertes === '1'
      ? 'alertes'
      : '';
  const toutes = depot ? await stock.tableau(depot.id) : [];
  const filtrees = (depot ? await stock.tableau(depot.id, { q, alertesSeulement: etat === 'alertes' }) : []).filter(
    (r) => (etat === 'rupture' ? r.etat === 'RUPTURE' : etat === 'ok' ? r.etat === 'OK' : true),
  );
  // Indicateurs du dépôt (tous articles suivis, sans filtre)
  const kpi = {
    articles: toutes.length,
    alertes: toutes.filter((r) => (r.seuil > 0 && r.quantite <= r.seuil) || r.quantite < 0).length,
    ruptures: toutes.filter((r) => r.quantite <= 0).length,
    unites: toutes.reduce((t, r) => t + Math.max(0, r.quantite), 0),
    valeur: 0,
    sansCout: 0,
  };
  // Valeur : coût de revient de l'article, à défaut le dernier coût d'achat saisi à une entrée
  const derniersCouts = new Map();
  if (depot) {
    const entrees = await MouvementStock.findAll({
      where: { depotId: depot.id, type: 'ENTREE', coutUnitaire: { [Op.ne]: null } },
      attributes: ['varianteId', 'coutUnitaire'],
      order: [['id', 'ASC']],
      raw: true,
    });
    for (const e of entrees) derniersCouts.set(e.varianteId, e.coutUnitaire);
  }
  for (const r of toutes) {
    if (r.quantite <= 0) continue;
    const cout = r.variante.coutRevient || derniersCouts.get(r.variante.id);
    if (cout) kpi.valeur += r.quantite * cout;
    else kpi.sansCout += 1;
  }
  // Pagination en mémoire (le tableau est calculé article par article)
  const { taille } = { taille: 25 };
  const pages = Math.max(1, Math.ceil(filtrees.length / taille));
  const page = Math.min(lirePage(req.query).page, pages);
  const lignes = filtrees.slice((page - 1) * taille, page * taille);
  const pagination = {
    page,
    pages,
    total: filtrees.length,
    taille,
    debut: filtrees.length ? (page - 1) * taille + 1 : 0,
    fin: Math.min(page * taille, filtrees.length),
  };
  const enAttente = await Transfert.count({
    where: { statut: 'EN_COURS', ...(depot ? { depotDestId: depot.id } : {}) },
  });
  res.render('pages/stock/index', {
    pageTitle: 'Stock',
    depots,
    depot,
    lignes,
    kpi,
    pagination,
    filters: { q, etat },
    manage: can(req.user, 'stock.manage'),
    enAttente,
  });
}

async function lignesForm(req, res, type) {
  const { depots, depot } = await choisirDepot(req);
  const titres = { ENTREE: 'Entrée en stock', SORTIE: 'Sortie de stock', TRANSFERT: 'Nouveau transfert' };
  const tousDepots =
    type === 'TRANSFERT'
      ? await Depot.findAll({ where: { actif: true }, include: [{ model: Site, as: 'site' }], order: [['nom', 'ASC']] })
      : [];
  const values = req.session.stockForm || {};
  delete req.session.stockForm;
  res.render('pages/stock/lignes', {
    pageTitle: titres[type],
    type,
    depots,
    depot,
    tousDepots,
    variantes: await stock.variantesStockees(),
    libelle: stock.libelleVariante,
    values,
  });
}

const entreeForm = (req, res) => lignesForm(req, res, 'ENTREE');
const sortieForm = (req, res) => lignesForm(req, res, 'SORTIE');
const transfertForm = (req, res) => lignesForm(req, res, 'TRANSFERT');

function saveEntreeSortie(sens) {
  return async (req, res) => {
    const back = `/stock/${sens > 0 ? 'entree' : 'sortie'}?depotId=${Number(req.body.depotId) || ''}`;
    try {
      const { depot, mouvements } = await stock.entreeOuSortie(req.user, sens, req.body);
      await audit.record(req, {
        action: sens > 0 ? 'stock.entree' : 'stock.sortie',
        entite: 'Depot',
        entiteId: depot.id,
        siteId: depot.siteId,
        apres: {
          reference: req.body.reference || null,
          motif: req.body.motif || null,
          lignes: mouvements.map((m) => ({ varianteId: m.varianteId, quantite: m.quantite })),
        },
      });
      req.flash(
        'success',
        `${sens > 0 ? 'Entrée' : 'Sortie'} enregistrée (${mouvements.length} ligne${mouvements.length > 1 ? 's' : ''}).`,
      );
      return res.redirect(`/stock?depotId=${depot.id}`);
    } catch (err) {
      req.session.stockForm = req.body;
      return fail(err, req, res, back);
    }
  };
}

async function createTransfert(req, res) {
  try {
    const t = await stock.creerTransfert(req.user, req.body);
    const source = await Depot.findByPk(t.depotSourceId);
    await audit.record(req, {
      action: 'stock.transfert.envoye',
      entite: 'Transfert',
      entiteId: t.id,
      siteId: source.siteId,
      apres: t,
    });
    req.flash('success', `Transfert #${t.id} envoyé. Le stock arrivera à destination à la réception.`);
    return res.redirect('/stock/transferts');
  } catch (err) {
    req.session.stockForm = req.body;
    return fail(err, req, res, `/stock/transferts/nouveau?depotId=${Number(req.body.depotSourceId) || ''}`);
  }
}

async function transferts(req, res) {
  const depots = await stock.depotsAccessibles(req.user);
  const ids = depots.map((d) => d.id);
  const { rows: list, pagination } = await paginer(req.query, ({ limit, offset }) =>
    Transfert.findAndCountAll({
      where: isGlobal(req.user) ? {} : { [Op.or]: [{ depotSourceId: ids }, { depotDestId: ids }] },
      include: [
        { model: Depot, as: 'source', include: [{ model: Site, as: 'site' }] },
        { model: Depot, as: 'destination', include: [{ model: Site, as: 'site' }] },
        { model: User, as: 'user', attributes: ['prenom', 'nom'] },
      ],
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      offset,
      distinct: true,
    }),
  );
  const variantes = new Map((await stock.variantesStockees()).map((v) => [v.id, stock.libelleVariante(v)]));
  res.render('pages/stock/transferts', {
    pageTitle: 'Transferts',
    transferts: list,
    pagination,
    variantes,
    accessibles: new Set(ids),
    manage: can(req.user, 'stock.manage'),
  });
}

function cloreTransfert(action) {
  return async (req, res) => {
    try {
      const t = await stock.cloreTransfert(req.user, Number(req.params.id), action);
      const depot = await Depot.findByPk(action === 'recevoir' ? t.depotDestId : t.depotSourceId);
      await audit.record(req, {
        action: action === 'recevoir' ? 'stock.transfert.recu' : 'stock.transfert.annule',
        entite: 'Transfert',
        entiteId: t.id,
        siteId: depot.siteId,
      });
      req.flash(
        'success',
        action === 'recevoir'
          ? `Transfert #${t.id} réceptionné.`
          : `Transfert #${t.id} annulé : stock rendu à la source.`,
      );
    } catch (err) {
      return fail(err, req, res, '/stock/transferts');
    }
    return res.redirect('/stock/transferts');
  };
}

async function inventaireForm(req, res) {
  const { depots, depot } = await choisirDepot(req);
  res.render('pages/stock/inventaire', {
    pageTitle: 'Inventaire',
    depots,
    depot,
    lignes: depot ? await stock.tableau(depot.id) : [],
  });
}

async function saveInventaire(req, res) {
  try {
    const inv = await stock.inventorier(req.user, req.body);
    const depot = await Depot.findByPk(inv.depotId);
    await audit.record(req, {
      action: 'stock.inventaire',
      entite: 'Inventaire',
      entiteId: inv.id,
      siteId: depot.siteId,
      apres: inv,
    });
    req.flash(
      'success',
      `Inventaire #${inv.id} enregistré : ${inv.nbEcarts} écart${inv.nbEcarts > 1 ? 's' : ''} ajusté${inv.nbEcarts > 1 ? 's' : ''}.`,
    );
    return res.redirect(`/stock/inventaires/${inv.id}`);
  } catch (err) {
    return fail(err, req, res, `/stock/inventaire?depotId=${Number(req.body.depotId) || ''}`);
  }
}

async function showInventaire(req, res) {
  const inv = await Inventaire.findByPk(req.params.id, {
    include: [
      { model: Depot, as: 'depot', include: [{ model: Site, as: 'site' }] },
      { model: User, as: 'user', attributes: ['prenom', 'nom'] },
    ],
  });
  if (!inv || !(isGlobal(req.user) || inv.depot.siteId === req.user.siteId)) {
    return res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });
  }
  return res.render('pages/stock/inventaire-detail', { pageTitle: `Inventaire #${inv.id}`, inv });
}

async function historique(req, res) {
  const { depots, depot } = await choisirDepot(req);
  const { type = '', varianteId = '', du = '', au = '' } = req.query;
  const where = { depotId: depot ? depot.id : 0 };
  if (TYPE_LABELS[type]) where.type = type;
  if (varianteId) where.varianteId = Number(varianteId) || 0;
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  if (day(du) || day(au)) {
    where.createdAt = {};
    if (day(du)) where.createdAt[Op.gte] = new Date(`${du}T00:00:00Z`);
    if (day(au)) where.createdAt[Op.lt] = new Date(new Date(`${au}T00:00:00Z`).getTime() + 86400000);
  }
  const { rows: mouvements, pagination } = await paginer(req.query, ({ limit, offset }) =>
    MouvementStock.findAndCountAll({
      where,
      include: [
        { model: Variante, as: 'variante', include: [{ model: Produit, as: 'produit' }] },
        { model: User, as: 'user', attributes: ['prenom', 'nom'] },
      ],
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      offset,
      distinct: true,
    }),
  );
  res.render('pages/stock/historique', {
    pageTitle: 'Historique du stock',
    depots,
    depot,
    mouvements,
    pagination,
    variantes: await stock.variantesStockees(),
    libelle: stock.libelleVariante,
    typeLabels: TYPE_LABELS,
    filters: { type, varianteId, du: day(du) || '', au: day(au) || '' },
  });
}

async function saveSeuil(req, res) {
  const depotId = Number(req.body.depotId);
  try {
    const n = await stock.definirSeuil(req.user, depotId, Number(req.body.varianteId), req.body.seuil);
    await audit.record(req, {
      action: 'stock.seuil',
      entite: 'StockNiveau',
      entiteId: n.id,
      apres: { varianteId: n.varianteId, depotId, seuil: n.seuilAlerte },
    });
    req.flash('success', "Seuil d'alerte mis à jour.");
  } catch (err) {
    return fail(err, req, res, `/stock?depotId=${depotId || ''}`);
  }
  return res.redirect(`/stock?depotId=${depotId}`);
}

async function nomenclature(req, res) {
  const liens = await Composant.findAll({
    include: [
      { model: Variante, as: 'variante', include: [{ model: Produit, as: 'produit' }] },
      { model: Variante, as: 'composant', include: [{ model: Produit, as: 'produit' }] },
    ],
    order: [['id', 'ASC']],
  });
  const ventes = await Variante.findAll({
    where: { actif: true },
    include: [{ model: Produit, as: 'produit', where: { actif: true } }],
    order: [
      [{ model: Produit, as: 'produit' }, 'nom', 'ASC'],
      ['ordre', 'ASC'],
    ],
  });
  res.render('pages/stock/nomenclature', {
    pageTitle: 'Nomenclature',
    liens,
    ventes,
    stockees: await stock.variantesStockees(),
    libelle: stock.libelleVariante,
  });
}

async function saveNomenclature(req, res) {
  if (req.body.supprimer) {
    const lien = await Composant.findByPk(Number(req.body.supprimer));
    if (lien) {
      await audit.record(req, {
        action: 'stock.nomenclature.supprime',
        entite: 'Composant',
        entiteId: lien.id,
        avant: lien,
      });
      await lien.destroy();
    }
    req.flash('success', 'Composant retiré.');
    return res.redirect('/stock/nomenclature');
  }
  const varianteId = Number(req.body.varianteId);
  const composantId = Number(req.body.composantId);
  const quantite = Number(req.body.quantite);
  const stockees = new Set((await stock.variantesStockees()).map((v) => v.id));
  if (
    !varianteId ||
    !stockees.has(composantId) ||
    varianteId === composantId ||
    !Number.isInteger(quantite) ||
    quantite <= 0
  ) {
    req.flash('error', 'Choisissez la prestation, un support stocké différent, et une quantité entière positive.');
    return res.redirect('/stock/nomenclature');
  }
  try {
    const lien = await Composant.create({ varianteId, composantId, quantite });
    await audit.record(req, {
      action: 'stock.nomenclature.ajout',
      entite: 'Composant',
      entiteId: lien.id,
      apres: lien,
    });
    req.flash('success', 'Composant ajouté.');
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    req.flash('error', 'Ce support est déjà lié à cette prestation.');
  }
  return res.redirect('/stock/nomenclature');
}

module.exports = {
  TYPE_LABELS,
  index,
  entreeForm,
  sortieForm,
  transfertForm,
  saveEntree: saveEntreeSortie(1),
  saveSortie: saveEntreeSortie(-1),
  createTransfert,
  transferts,
  recevoirTransfert: cloreTransfert('recevoir'),
  annulerTransfert: cloreTransfert('annuler'),
  inventaireForm,
  saveInventaire,
  showInventaire,
  historique,
  saveSeuil,
  nomenclature,
  saveNomenclature,
};
