/**
 * Stock par dépôt. Le solde (stock_niveaux) et le mouvement sont écrits dans la même transaction,
 * avec verrou sur la ligne de solde : deux sorties simultanées ne peuvent pas rendre le stock négatif.
 */
const { Op } = require('sequelize');
const { isGlobal } = require('../config/permissions');

const db = () => require('../models');

class StockError extends Error {
  constructor(message, field = '_form', status = 422) {
    super(message);
    this.name = 'StockError';
    this.field = field;
    this.status = status;
  }
}

/** Dépôts actifs visibles par l'utilisateur (tous pour l'admin, ceux de son site sinon). */
function depotsAccessibles(user) {
  const { Depot, Site } = db();
  return Depot.findAll({
    where: { actif: true, ...(isGlobal(user) ? {} : { siteId: user.siteId }) },
    include: [{ model: Site, as: 'site' }],
    order: [
      [{ model: Site, as: 'site' }, 'nom', 'ASC'],
      ['estPrincipal', 'DESC'],
      ['nom', 'ASC'],
    ],
  });
}

async function depotAccessible(user, depotId, transaction) {
  const { Depot } = db();
  const depot = await Depot.findOne({ where: { id: depotId || 0, actif: true }, transaction });
  if (!depot || !(isGlobal(user) || depot.siteId === user.siteId))
    throw new StockError('Dépôt introuvable', 'depotId', 404);
  return depot;
}

/** Variantes actives d'articles stockés (supports). */
function variantesStockees() {
  const { Variante, Produit } = db();
  return Variante.findAll({
    where: { actif: true },
    include: [{ model: Produit, as: 'produit', where: { suiviStock: true, actif: true } }],
    order: [
      [{ model: Produit, as: 'produit' }, 'nom', 'ASC'],
      ['ordre', 'ASC'],
    ],
  });
}

const libelleVariante = (v) => (v.libelle === 'Standard' ? v.produit.nom : `${v.produit.nom} · ${v.libelle}`);

/**
 * Applique une variation de stock (cœur du module).
 * @returns {Promise<import('sequelize').Model>} le mouvement créé
 */
async function alerterSeuil(transaction, { varianteId, depotId, quantite, seuil }) {
  const { Variante, Produit, Depot } = db();
  const notifications = require('./notification.service');
  const v = await Variante.findByPk(varianteId, { include: [{ model: Produit, as: 'produit' }], transaction });
  const depot = await Depot.findByPk(depotId, { transaction });
  await notifications.notifier(
    await notifications.responsables(depot.siteId),
    {
      type: 'STOCK_BAS',
      titre: `Stock bas : ${libelleVariante(v)}`,
      corps: `${quantite} restant(s) au ${depot.nom} (seuil ${seuil})`,
      url: `/stock?depotId=${depot.id}&alertes=1`,
    },
    { transaction },
  );
}

async function appliquer(
  transaction,
  { varianteId, depotId, delta, type, userId, autoriserNegatif = false, ...extra },
) {
  const { StockNiveau, MouvementStock } = db();
  if (!Number.isInteger(delta) || delta === 0) throw new StockError('Quantité invalide');
  await StockNiveau.findOrCreate({ where: { varianteId, depotId }, defaults: { quantite: 0 }, transaction });
  const niveau = await StockNiveau.findOne({
    where: { varianteId, depotId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  const apres = niveau.quantite + delta;
  if (apres < 0 && !autoriserNegatif) {
    const { Variante, Produit } = db();
    const v = await Variante.findByPk(varianteId, { include: [{ model: Produit, as: 'produit' }], transaction });
    throw new StockError(`Stock insuffisant pour « ${libelleVariante(v)} » : ${niveau.quantite} disponible(s)`);
  }
  await niveau.update({ quantite: apres }, { transaction });
  // Passage sous le seuil d'alerte : gérants du site et administrateurs prévenus après validation.
  if (delta < 0 && niveau.seuilAlerte > 0 && apres <= niveau.seuilAlerte && apres - delta > niveau.seuilAlerte) {
    await alerterSeuil(transaction, { varianteId, depotId, quantite: apres, seuil: niveau.seuilAlerte });
  }
  return MouvementStock.create(
    { varianteId, depotId, type, quantite: delta, stockApres: apres, userId, ...extra },
    { transaction },
  );
}

/** Lit des lignes { varianteId, quantite[, coutUnitaire] } d'un formulaire et vérifie qu'il s'agit d'articles stockés. */
async function lireLignes(body, { avecCout = false } = {}) {
  const raw = Array.isArray(body.lignes) ? body.lignes : Object.values(body.lignes || {});
  const lignes = [];
  for (const r of raw) {
    const varianteId = Number.parseInt(r.varianteId, 10);
    const qStr = String(r.quantite ?? '').trim();
    if (!varianteId && !qStr) continue;
    const quantite = Number(qStr);
    if (!varianteId) throw new StockError('Choisissez un article sur chaque ligne', 'lignes');
    if (!Number.isInteger(quantite) || quantite <= 0)
      throw new StockError('Les quantités doivent être des entiers positifs', 'lignes');
    const ligne = { varianteId, quantite };
    if (avecCout && String(r.coutUnitaire ?? '').trim()) {
      const cout = Number(String(r.coutUnitaire).replace(/\s/g, ''));
      if (!Number.isInteger(cout) || cout < 0) throw new StockError('Coût unitaire invalide', 'lignes');
      ligne.coutUnitaire = cout;
    }
    lignes.push(ligne);
  }
  if (!lignes.length) throw new StockError('Ajoutez au moins une ligne', 'lignes');
  const ids = [...new Set(lignes.map((l) => l.varianteId))];
  const stockees = new Set((await variantesStockees()).map((v) => v.id));
  if (ids.some((id) => !stockees.has(id))) throw new StockError("Un article n'est pas suivi en stock", 'lignes');
  return lignes;
}

async function entreeOuSortie(user, sens, body) {
  const { sequelize } = db();
  const motif =
    String(body.motif || '')
      .trim()
      .slice(0, 255) || null;
  const reference =
    String(body.reference || '')
      .trim()
      .slice(0, 80) || null;
  if (sens < 0 && !motif) throw new StockError('Le motif est obligatoire pour une sortie', 'motif');
  const lignes = await lireLignes(body, { avecCout: sens > 0 });
  return sequelize.transaction(async (transaction) => {
    const depot = await depotAccessible(user, Number(body.depotId), transaction);
    const mouvements = [];
    for (const l of lignes) {
      mouvements.push(
        await appliquer(transaction, {
          varianteId: l.varianteId,
          depotId: depot.id,
          delta: sens * l.quantite,
          type: sens > 0 ? 'ENTREE' : 'SORTIE',
          userId: user.id,
          coutUnitaire: l.coutUnitaire ?? null,
          motif,
          reference,
        }),
      );
    }
    return { depot, mouvements };
  });
}

async function creerTransfert(user, body) {
  const { sequelize, Transfert, Depot } = db();
  const lignes = await lireLignes(body);
  const motif =
    String(body.motif || '')
      .trim()
      .slice(0, 255) || null;
  return sequelize.transaction(async (transaction) => {
    const source = await depotAccessible(user, Number(body.depotSourceId), transaction);
    // Destination : tout dépôt actif, y compris d'un autre site.
    const dest = await Depot.findOne({ where: { id: Number(body.depotDestId) || 0, actif: true }, transaction });
    if (!dest) throw new StockError('Choisissez le dépôt de destination', 'depotDestId');
    if (dest.id === source.id) throw new StockError('La destination doit être différente de la source', 'depotDestId');
    const transfert = await Transfert.create(
      { depotSourceId: source.id, depotDestId: dest.id, lignes, motif, userId: user.id },
      { transaction },
    );
    for (const l of lignes) {
      await appliquer(transaction, {
        varianteId: l.varianteId,
        depotId: source.id,
        delta: -l.quantite,
        type: 'TRANSFERT_SORTIE',
        userId: user.id,
        transfertId: transfert.id,
        motif: `Transfert #${transfert.id}`,
      });
    }
    return transfert;
  });
}

/** Réception (dépôt destinataire) ou annulation (retour à la source) d'un transfert en cours. */
async function cloreTransfert(user, transfertId, action) {
  const { sequelize, Transfert } = db();
  return sequelize.transaction(async (transaction) => {
    const t = await Transfert.findByPk(transfertId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!t) throw new StockError('Transfert introuvable', '_form', 404);
    if (t.statut !== 'EN_COURS') throw new StockError('Ce transfert est déjà clôturé');
    const recevoir = action === 'recevoir';
    const depotId = recevoir ? t.depotDestId : t.depotSourceId;
    await depotAccessible(user, depotId, transaction);
    for (const l of t.lignes) {
      await appliquer(transaction, {
        varianteId: l.varianteId,
        depotId,
        delta: l.quantite,
        type: 'TRANSFERT_ENTREE',
        userId: user.id,
        transfertId: t.id,
        motif: recevoir ? `Réception transfert #${t.id}` : `Annulation transfert #${t.id}`,
      });
    }
    await t.update(
      { statut: recevoir ? 'RECU' : 'ANNULE', clotureParId: user.id, clotureLe: new Date() },
      { transaction },
    );
    return t;
  });
}

/** Inventaire : ajuste chaque article compté à la quantité constatée. */
async function inventorier(user, body) {
  const { sequelize, Inventaire, StockNiveau } = db();
  const comptes = body.comptes || {};
  const stockees = await variantesStockees();
  return sequelize.transaction(async (transaction) => {
    const depot = await depotAccessible(user, Number(body.depotId), transaction);
    const lignes = [];
    for (const v of stockees) {
      // Clés « v<id> » : des clés numériques seraient compactées en tableau par le parseur de formulaires.
      const raw = String(comptes[`v${v.id}`] ?? '').trim();
      if (raw === '') continue;
      const compte = Number(raw);
      if (!Number.isInteger(compte) || compte < 0)
        throw new StockError(`Quantité comptée invalide pour « ${libelleVariante(v)} »`, 'comptes');
      const niveau = await StockNiveau.findOne({ where: { varianteId: v.id, depotId: depot.id }, transaction });
      const theorique = niveau ? niveau.quantite : 0;
      lignes.push({ varianteId: v.id, libelle: libelleVariante(v), theorique, compte, ecart: compte - theorique });
    }
    if (!lignes.length) throw new StockError('Saisissez au moins une quantité comptée', 'comptes');
    const inventaire = await Inventaire.create(
      {
        depotId: depot.id,
        lignes,
        nbEcarts: lignes.filter((l) => l.ecart !== 0).length,
        commentaire:
          String(body.commentaire || '')
            .trim()
            .slice(0, 255) || null,
        userId: user.id,
      },
      { transaction },
    );
    for (const l of lignes.filter((x) => x.ecart !== 0)) {
      await appliquer(transaction, {
        varianteId: l.varianteId,
        depotId: depot.id,
        delta: l.ecart,
        type: 'INVENTAIRE',
        userId: user.id,
        inventaireId: inventaire.id,
        motif: `Inventaire #${inventaire.id}`,
        autoriserNegatif: true,
      });
    }
    return inventaire;
  });
}

async function definirSeuil(user, depotId, varianteId, valeur) {
  const { StockNiveau } = db();
  const seuil = Number(String(valeur ?? '').trim() || 0);
  if (!Number.isInteger(seuil) || seuil < 0) throw new StockError('Seuil invalide', 'seuil');
  const depot = await depotAccessible(user, depotId);
  const [niveau] = await StockNiveau.findOrCreate({
    where: { varianteId, depotId: depot.id },
    defaults: { quantite: 0 },
  });
  await niveau.update({ seuilAlerte: seuil });
  return niveau;
}

const etatNiveau = (quantite, seuil) => (quantite <= 0 ? 'RUPTURE' : quantite <= seuil ? 'FAIBLE' : 'OK');

/** Tableau de stock d'un dépôt : tous les articles stockés, même jamais mouvementés. */
async function tableau(depotId, { q = '', alertesSeulement = false } = {}) {
  const { StockNiveau } = db();
  const variantes = await variantesStockees();
  const niveaux = await StockNiveau.findAll({ where: { depotId } });
  const parVariante = new Map(niveaux.map((n) => [n.varianteId, n]));
  const needle = q.trim().toLowerCase();
  return (
    variantes
      .map((v) => {
        const n = parVariante.get(v.id);
        const quantite = n ? n.quantite : 0;
        const seuil = n ? n.seuilAlerte : 0;
        return { variante: v, libelle: libelleVariante(v), quantite, seuil, etat: etatNiveau(quantite, seuil) };
      })
      .filter(
        (r) =>
          !needle || r.libelle.toLowerCase().includes(needle) || r.variante.reference.toLowerCase().includes(needle),
      )
      // « À réapprovisionner » : seuil défini et atteint, ou stock négatif (articles jamais configurés exclus).
      .filter((r) => !alertesSeulement || (r.seuil > 0 && r.quantite <= r.seuil) || r.quantite < 0)
  );
}

/** Articles sous le seuil (avec un seuil défini) dans les dépôts accessibles — carte de l'accueil. */
async function alertes(user, limit = 8) {
  const { StockNiveau, Depot, Variante, Produit } = db();
  const rows = await StockNiveau.findAll({
    where: { seuilAlerte: { [Op.gt]: 0 } },
    include: [
      { model: Depot, as: 'depot', where: { actif: true, ...(isGlobal(user) ? {} : { siteId: user.siteId }) } },
      {
        model: Variante,
        as: 'variante',
        where: { actif: true },
        include: [{ model: Produit, as: 'produit', where: { suiviStock: true } }],
      },
    ],
  });
  return rows
    .filter((r) => r.quantite <= r.seuilAlerte)
    .sort((a, b) => a.quantite / a.seuilAlerte - b.quantite / b.seuilAlerte)
    .slice(0, limit)
    .map((r) => ({
      libelle: libelleVariante(r.variante),
      depot: r.depot.nom,
      quantite: r.quantite,
      seuil: r.seuilAlerte,
    }));
}

/**
 * Consommation à la vente (sprint 6) : l'article lui-même s'il est stocké, plus ses composants.
 * sens = -1 pour une vente, +1 pour un retour / une annulation.
 */
async function consommer(
  transaction,
  { varianteId, quantite, depotId, userId, reference, sens = -1, autoriserNegatif = false },
) {
  const { Variante, Produit, Composant } = db();
  const v = await Variante.findByPk(varianteId, { include: [{ model: Produit, as: 'produit' }], transaction });
  const besoins = [];
  if (v && v.produit.suiviStock) besoins.push({ varianteId: v.id, quantite });
  const composants = await Composant.findAll({ where: { varianteId }, transaction });
  for (const c of composants) besoins.push({ varianteId: c.composantId, quantite: c.quantite * quantite });
  const mouvements = [];
  for (const b of besoins) {
    mouvements.push(
      await appliquer(transaction, {
        varianteId: b.varianteId,
        depotId,
        delta: sens * b.quantite,
        type: sens < 0 ? 'VENTE' : 'RETOUR_VENTE',
        userId,
        reference,
        autoriserNegatif: sens > 0 || autoriserNegatif,
      }),
    );
  }
  return mouvements;
}

module.exports = {
  StockError,
  depotsAccessibles,
  depotAccessible,
  variantesStockees,
  libelleVariante,
  appliquer,
  entreeOuSortie,
  creerTransfert,
  cloreTransfert,
  inventorier,
  definirSeuil,
  tableau,
  alertes,
  consommer,
};
