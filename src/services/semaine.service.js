/**
 * Rapport de la semaine d'un employé (sa machine, sa caisse) : recettes par jour et par mode,
 * dépenses, versements déjà faits, espèces à verser, commandes de la semaine.
 * Semaine du lundi au dimanche ; dates en UTC (Dakar = UTC+0).
 */
const { Op } = require('sequelize');

const db = () => require('../models');
const JOUR = 86400000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);

/** Lundi de la semaine contenant `date` (AAAA-MM-JJ), ou de la semaine en cours. */
function lundiDe(date) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(date || '') && !Number.isNaN(Date.parse(date));
  const d = new Date(`${ok ? date : iso(Date.now())}T00:00:00Z`);
  const decalage = (d.getUTCDay() + 6) % 7; // lundi = 0
  return iso(d.getTime() - decalage * JOUR);
}

async function rapport(user, date) {
  const { Mouvement, SessionCaisse, ModePaiement, Caisse, Commande } = db();
  const lundi = lundiDe(date);
  const debut = new Date(`${lundi}T00:00:00Z`);
  const fin = new Date(debut.getTime() + 7 * JOUR);
  const jours = Array.from({ length: 7 }, (_, i) => iso(debut.getTime() + i * JOUR));

  const mouvements = await Mouvement.findAll({
    where: {
      type: ['ENCAISSEMENT', 'REMBOURSEMENT', 'DEPENSE', 'RETRAIT', 'APPORT'],
      annule: false,
      createdAt: { [Op.gte]: debut, [Op.lt]: fin },
    },
    include: [
      { model: SessionCaisse, as: 'session', where: { userId: user.id }, attributes: ['id', 'caisseId'] },
      { model: ModePaiement, as: 'mode', attributes: ['code', 'libelle'] },
    ],
    order: [['createdAt', 'ASC']],
  });

  const parJour = new Map(jours.map((j) => [j, { jour: j, recettes: 0, depenses: 0, versements: 0, operations: 0 }]));
  const parMode = new Map();
  const tot = { recettes: 0, recettesEspeces: 0, depenses: 0, depensesEspeces: 0, versements: 0, apports: 0 };
  for (const m of mouvements) {
    const j = parJour.get(iso(m.createdAt));
    const signe = m.sens * m.montant;
    if (m.type === 'ENCAISSEMENT' || m.type === 'REMBOURSEMENT') {
      tot.recettes += signe;
      if (m.estEspeces) tot.recettesEspeces += signe;
      if (j) {
        j.recettes += signe;
        j.operations += 1;
      }
      const cur = parMode.get(m.mode.code) || { libelle: m.mode.libelle, montant: 0, nombre: 0 };
      cur.montant += signe;
      cur.nombre += 1;
      parMode.set(m.mode.code, cur);
    } else if (m.type === 'DEPENSE') {
      tot.depenses += m.montant;
      if (m.estEspeces) tot.depensesEspeces += m.montant;
      if (j) j.depenses += m.montant;
    } else if (m.type === 'RETRAIT') {
      tot.versements += m.montant;
      if (j) j.versements += m.montant;
    } else if (m.type === 'APPORT') {
      tot.apports += m.montant;
    }
  }

  // Caisse ouverte en ce moment : espèces théoriques = ce qu'il reste à verser
  const caisseService = require('./caisse.service');
  const ouverte = await caisseService.sessionOuverte(user);
  const especesEnCaisse = ouverte ? (await caisseService.etat(ouverte)).especesTheoriques : null;
  const caisses = await Caisse.findAll({
    include: [{ association: 'caissiers', where: { id: user.id }, attributes: [], through: { attributes: [] } }],
    attributes: ['id', 'libelle'],
  });

  const commandes = await Commande.findAll({
    where: { userId: user.id, statut: { [Op.ne]: 'ANNULEE' }, createdAt: { [Op.gte]: debut, [Op.lt]: fin } },
    attributes: ['id', 'total', 'montantPaye', 'statut'],
  });

  return {
    lundi,
    dimanche: jours[6],
    precedent: iso(debut.getTime() - 7 * JOUR),
    suivant: iso(debut.getTime() + 7 * JOUR),
    estSemaineCourante: lundi === lundiDe(),
    jours: [...parJour.values()],
    parMode: [...parMode.values()].sort((a, b) => b.montant - a.montant),
    totaux: { ...tot, net: tot.recettes - tot.depenses },
    especesEnCaisse,
    sessionOuverte: ouverte,
    caisses: caisses.map((c) => c.libelle),
    commandes: {
      nombre: commandes.length,
      montant: commandes.reduce((s, c) => s + c.total, 0),
      reste: commandes.reduce((s, c) => s + Math.max(0, c.total - c.montantPaye), 0),
      livrees: commandes.filter((c) => c.statut === 'LIVREE').length,
    },
  };
}

module.exports = { rapport, lundiDe };
