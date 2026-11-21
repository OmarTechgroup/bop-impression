/**
 * Règles métier du cycle de caisse. Tous les montants sont des entiers FCFA
 * et tous les totaux sont recalculés ici, jamais repris du navigateur.
 */
const { Op, UniqueConstraintError } = require('sequelize');
const { ROLES, isGlobal } = require('../config/permissions');
const { parseFCFA, formatFCFA } = require('../utils/money');

const db = () => require('../models');

/** Coupures FCFA (BCEAO). La clé sert de nom de champ dans les formulaires. */
const COUPURES = [
  { key: 'B10000', valeur: 10000, label: '10 000', type: 'billet' },
  { key: 'B5000', valeur: 5000, label: '5 000', type: 'billet' },
  { key: 'B2000', valeur: 2000, label: '2 000', type: 'billet' },
  { key: 'B1000', valeur: 1000, label: '1 000', type: 'billet' },
  { key: 'B500', valeur: 500, label: '500', type: 'billet' },
  { key: 'P500', valeur: 500, label: '500', type: 'pièce' },
  { key: 'P250', valeur: 250, label: '250', type: 'pièce' },
  { key: 'P200', valeur: 200, label: '200', type: 'pièce' },
  { key: 'P100', valeur: 100, label: '100', type: 'pièce' },
  { key: 'P50', valeur: 50, label: '50', type: 'pièce' },
  { key: 'P25', valeur: 25, label: '25', type: 'pièce' },
  { key: 'P10', valeur: 10, label: '10', type: 'pièce' },
  { key: 'P5', valeur: 5, label: '5', type: 'pièce' },
];

class CaisseError extends Error {
  constructor(message, field = '_form', status = 422) {
    super(message);
    this.name = 'CaisseError';
    this.field = field;
    this.status = status;
  }
}

/** Normalise un comptage { B10000: '8', … } -> { detail: {B10000: 8}, total }. Lève une erreur si invalide. */
function lireComptage(input = {}) {
  const detail = {};
  let total = 0;
  for (const c of COUPURES) {
    const raw = input[c.key];
    if (raw === undefined || String(raw).trim() === '') continue;
    const n = Number(String(raw).trim());
    if (!Number.isInteger(n) || n < 0 || n > 100000) {
      throw new CaisseError(`Quantité invalide pour ${c.label} (${c.type})`, `comptage.${c.key}`);
    }
    if (n > 0) {
      detail[c.key] = n;
      total += n * c.valeur;
    }
  }
  return { detail, total };
}

/** Montant saisi en direct ou, à défaut, total du comptage. */
function lireMontantOuComptage(body, champMontant) {
  const comptage = lireComptage(body.comptage || {});
  if (body.saisie === 'global') {
    const montant = parseFCFA(body[champMontant]);
    if (montant === null || montant < 0) throw new CaisseError('Montant invalide', champMontant);
    return { montant, comptage: null };
  }
  return { montant: comptage.total, comptage: comptage.detail };
}

/** Caisses actives que l'utilisateur peut ouvrir (affecté, ou admin/gérant du site). */
async function caissesOuvrables(user) {
  const { Caisse, Site, User, SessionCaisse } = db();
  const where = { actif: true };
  const include = [{ model: Site, as: 'site' }];
  if (user.role === ROLES.CAISSIER) {
    include.push({ model: User, as: 'caissiers', where: { id: user.id }, attributes: [], through: { attributes: [] } });
  } else if (!isGlobal(user)) {
    where.siteId = user.siteId;
  }
  const caisses = await Caisse.findAll({ where, include, order: [['code', 'ASC']] });
  const ouvertes = await SessionCaisse.findAll({
    where: { caisseOuverteId: { [Op.in]: caisses.map((c) => c.id) } },
    include: [{ model: User, as: 'caissier', attributes: ['id', 'prenom', 'nom'] }],
  });
  const parCaisse = new Map(ouvertes.map((s) => [s.caisseId, s]));
  return caisses.map((c) => ({ caisse: c, session: parCaisse.get(c.id) || null }));
}

async function peutOuvrir(user, caisse) {
  if (!caisse || !caisse.actif) return false;
  if (isGlobal(user)) return true;
  if (user.role === ROLES.GERANT) return caisse.siteId === user.siteId;
  const { CaisseUser } = db();
  return Boolean(await CaisseUser.findOne({ where: { caisseId: caisse.id, userId: user.id } }));
}

function sessionOuverte(user) {
  const { SessionCaisse, Caisse, Site } = db();
  return SessionCaisse.findOne({
    where: { userOuvertId: user.id },
    include: [{ model: Caisse, as: 'caisse', include: [{ model: Site, as: 'site' }] }],
  });
}

/** Fond laissé à la dernière clôture de la caisse (proposé à l'ouverture suivante). */
async function dernierFond(caisseId) {
  const { SessionCaisse } = db();
  const last = await SessionCaisse.findOne({
    where: { caisseId, statut: { [Op.ne]: 'OUVERTE' } },
    order: [
      ['clotureLe', 'DESC'],
      ['id', 'DESC'],
    ],
  });
  return last && last.fondLaisse !== null ? last.fondLaisse : 0;
}

async function ouvrir(user, caisseId, body) {
  const { sequelize, Caisse, SessionCaisse } = db();
  const caisse = await Caisse.findByPk(caisseId);
  if (!(await peutOuvrir(user, caisse)))
    throw new CaisseError("Vous n'êtes pas autorisé à ouvrir cette caisse", '_form', 403);
  const { montant, comptage } = lireMontantOuComptage(body, 'fond');

  try {
    return await sequelize.transaction(async (transaction) => {
      if (await SessionCaisse.findOne({ where: { userOuvertId: user.id }, transaction })) {
        throw new CaisseError('Vous avez déjà une caisse ouverte : clôturez-la avant d’en ouvrir une autre');
      }
      if (await SessionCaisse.findOne({ where: { caisseOuverteId: caisse.id }, transaction })) {
        throw new CaisseError('Cette caisse est déjà ouverte par une autre personne');
      }
      return SessionCaisse.create(
        {
          caisseId: caisse.id,
          siteId: caisse.siteId,
          userId: user.id,
          statut: 'OUVERTE',
          fondInitial: montant,
          comptageOuverture: comptage,
          ouvertLe: new Date(),
          caisseOuverteId: caisse.id,
          userOuvertId: user.id,
        },
        { transaction },
      );
    });
  } catch (err) {
    // Deux ouvertures simultanées : l'index unique tranche.
    if (err instanceof UniqueConstraintError)
      throw new CaisseError('Cette caisse vient d’être ouverte par quelqu’un d’autre');
    throw err;
  }
}

/** État calculé d'une session : espèces théoriques, encaissé par mode, mouvements. */
async function etat(session, { transaction } = {}) {
  const { Mouvement, ModePaiement, User } = db();
  const mouvements = await Mouvement.findAll({
    where: { sessionId: session.id },
    include: [
      { model: ModePaiement, as: 'mode' },
      { model: User, as: 'user', attributes: ['id', 'prenom', 'nom'] },
    ],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    transaction,
  });
  let especes = session.fondInitial;
  const entrees = { especes: 0, autres: 0 };
  const sorties = { especes: 0, autres: 0 };
  const parMode = new Map();
  for (const m of mouvements) {
    const signe = m.sens * m.montant;
    if (m.estEspeces) especes += signe;
    const bucket = m.sens > 0 ? entrees : sorties;
    bucket[m.estEspeces ? 'especes' : 'autres'] += m.montant;
  }
  // Encaissé par mode = encaissements non annulés.
  for (const m of mouvements) {
    if (m.type !== 'ENCAISSEMENT' || m.annule) continue;
    const key = m.mode.code;
    const cur = parMode.get(key) || {
      code: key,
      libelle: m.mode.libelle,
      estEspeces: m.estEspeces,
      montant: 0,
      nombre: 0,
    };
    cur.montant += m.montant;
    cur.nombre += 1;
    parMode.set(key, cur);
  }
  const encaisse = [...parMode.values()].sort((a, b) => b.montant - a.montant);
  return {
    mouvements,
    especesTheoriques: especes,
    encaisse,
    totalEncaisse: encaisse.reduce((s, x) => s + x.montant, 0),
    entrees,
    sorties,
  };
}

const REGLES = {
  ENCAISSEMENT: { sens: 1, especesSeulement: false, motifObligatoire: false },
  APPORT: { sens: 1, especesSeulement: true, motifObligatoire: true },
  RETRAIT: { sens: -1, especesSeulement: true, motifObligatoire: true },
  DEPENSE: { sens: -1, especesSeulement: false, motifObligatoire: true },
};

/** Verrouille la session (MySQL : SELECT … FOR UPDATE) et vérifie qu'elle est ouverte et à l'utilisateur. */
async function verrouillerSessionOuverte(user, sessionId, transaction) {
  const { SessionCaisse } = db();
  const session = await SessionCaisse.findByPk(sessionId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!session || session.userId !== user.id) throw new CaisseError('Session introuvable', '_form', 404);
  if (session.statut !== 'OUVERTE') throw new CaisseError('Cette session est clôturée : aucune écriture possible');
  return session;
}

async function ajouterMouvement(user, sessionId, body) {
  const { sequelize, Mouvement, ModePaiement } = db();
  const type = String(body.type || '');
  const regle = REGLES[type];
  if (!regle) throw new CaisseError('Type de mouvement invalide', 'type');
  const montant = parseFCFA(body.montant);
  if (!montant || montant <= 0) throw new CaisseError('Saisissez un montant supérieur à 0', 'montant');
  const motif = String(body.motif || '')
    .trim()
    .slice(0, 255);
  if (regle.motifObligatoire && !motif) throw new CaisseError('Le motif est obligatoire', 'motif');
  const reference =
    String(body.reference || '')
      .trim()
      .slice(0, 80) || null;

  const mode = regle.especesSeulement
    ? await ModePaiement.findOne({ where: { code: 'ESPECES' } })
    : await ModePaiement.findOne({ where: { id: Number(body.modePaiementId) || 0, actif: true } });
  if (!mode) throw new CaisseError('Choisissez un mode de paiement', 'modePaiementId');

  return sequelize.transaction(async (transaction) => {
    const session = await verrouillerSessionOuverte(user, sessionId, transaction);
    if (regle.sens < 0 && mode.estEspeces) {
      const { especesTheoriques } = await etat(session, { transaction });
      if (montant > especesTheoriques) {
        throw new CaisseError(`Montant supérieur aux espèces en caisse (${formatFCFA(especesTheoriques)})`, 'montant');
      }
    }
    const mouvement = await Mouvement.create(
      {
        sessionId: session.id,
        type,
        sens: regle.sens,
        montant,
        modePaiementId: mode.id,
        estEspeces: mode.estEspeces,
        motif: motif || null,
        reference,
        userId: user.id,
      },
      { transaction },
    );
    // Dépense rapide depuis la caisse : elle alimente aussi le module Dépenses (catégorie « Divers »).
    if (type === 'DEPENSE') {
      await require('./depense.service').depuisMouvementCaisse(transaction, { user, session, mouvement });
    }
    return mouvement;
  });
}

/** Répercute l'annulation d'un mouvement sur le paiement de commande ou la dépense qui lui est liée. */
async function repercuterAnnulation(transaction, origine, motif, user) {
  const { CommandePaiement, Commande, CommandeEvenement, Depense } = db();
  const paiement = await CommandePaiement.findOne({ where: { mouvementId: origine.id }, transaction });
  if (paiement) {
    const commande = await Commande.findByPk(paiement.commandeId, { transaction, lock: transaction.LOCK.UPDATE });
    await paiement.update({ annule: true }, { transaction });
    await require('./document.service').annulerRecu(transaction, paiement.id, motif);
    await commande.update({ montantPaye: commande.montantPaye - paiement.sens * paiement.montant }, { transaction });
    await CommandeEvenement.create(
      {
        commandeId: commande.id,
        type: 'PAIEMENT_ANNULE',
        detail:
          `${paiement.sens > 0 ? 'Paiement' : 'Remboursement'} de ${formatFCFA(paiement.montant)} annulé · ${motif}`.slice(
            0,
            255,
          ),
        userId: user.id,
      },
      { transaction },
    );
  }
  const depense = await Depense.findOne({ where: { mouvementId: origine.id }, transaction });
  if (depense && depense.statut === 'ACTIVE') {
    await depense.update({ statut: 'ANNULEE', motifAnnulation: motif }, { transaction });
  }
}

async function annulerMouvement(user, sessionId, mouvementId, motifSaisi) {
  const { sequelize, Mouvement } = db();
  const motif = String(motifSaisi || '')
    .trim()
    .slice(0, 255);
  if (!motif) throw new CaisseError("Indiquez le motif de l'annulation", 'motif');
  return sequelize.transaction(async (transaction) => {
    const session = await verrouillerSessionOuverte(user, sessionId, transaction);
    const origine = await Mouvement.findOne({ where: { id: mouvementId, sessionId: session.id }, transaction });
    if (!origine) throw new CaisseError('Mouvement introuvable', '_form', 404);
    if (origine.type === 'ANNULATION') throw new CaisseError('Une annulation ne peut pas elle-même être annulée');
    if (origine.annule) throw new CaisseError('Ce mouvement est déjà annulé');
    if (origine.sens > 0 && origine.estEspeces) {
      const { especesTheoriques } = await etat(session, { transaction });
      if (origine.montant > especesTheoriques) {
        throw new CaisseError('Annulation impossible : les espèces en caisse sont insuffisantes');
      }
    }
    const annulation = await Mouvement.create(
      {
        sessionId: session.id,
        type: 'ANNULATION',
        sens: -origine.sens,
        montant: origine.montant,
        modePaiementId: origine.modePaiementId,
        estEspeces: origine.estEspeces,
        motif,
        reference: origine.reference,
        mouvementAnnuleId: origine.id,
        userId: user.id,
      },
      { transaction },
    );
    await origine.update({ annule: true }, { transaction });
    await repercuterAnnulation(transaction, origine, motif, user);
    return { origine, annulation };
  });
}

async function cloturer(user, sessionId, body) {
  const { sequelize, Caisse } = db();
  const { montant: reel, comptage } = lireMontantOuComptage(body, 'reel');
  const justification = String(body.justification || '').trim() || null;
  const fondLaisse =
    body.fondLaisse === undefined || String(body.fondLaisse).trim() === '' ? 0 : parseFCFA(body.fondLaisse);
  if (fondLaisse === null || fondLaisse < 0) throw new CaisseError('Fond laissé invalide', 'fondLaisse');
  if (fondLaisse > reel)
    throw new CaisseError('Le fond laissé ne peut pas dépasser les espèces comptées', 'fondLaisse');

  return sequelize.transaction(async (transaction) => {
    const session = await verrouillerSessionOuverte(user, sessionId, transaction);
    const caisse = await Caisse.findByPk(session.caisseId, { transaction });
    const calc = await etat(session, { transaction });
    const ecart = reel - calc.especesTheoriques;
    const horsSeuil = Math.abs(ecart) > caisse.seuilEcart;
    if (horsSeuil && !justification) {
      throw new CaisseError(
        `Écart de ${formatFCFA(ecart)} supérieur au seuil (${formatFCFA(caisse.seuilEcart)}) : justification obligatoire`,
        'justification',
      );
    }
    const now = new Date();
    await session.update(
      {
        statut: horsSeuil ? 'CLOTUREE' : 'VALIDEE',
        clotureLe: now,
        clotureParId: user.id,
        theoriqueEspeces: calc.especesTheoriques,
        reelEspeces: reel,
        ecart,
        justification,
        comptageCloture: comptage,
        recapModes: calc.encaisse,
        fondLaisse,
        valideLe: horsSeuil ? null : now,
        valideParId: null,
        caisseOuverteId: null,
        userOuvertId: null,
      },
      { transaction },
    );
    if (horsSeuil) {
      const notifications = require('./notification.service');
      await notifications.notifier(
        await notifications.responsables(session.siteId),
        {
          type: 'ECART_CAISSE',
          titre: `Écart de caisse : ${caisse.libelle}`,
          corps: `${formatFCFA(ecart)} à la clôture de ${user.prenom} ${user.nom} · à valider`,
          url: `/caisse/sessions/${session.id}`,
        },
        { transaction },
      );
    }
    return { session, ecart, horsSeuil };
  });
}

async function valider(user, sessionId) {
  const { SessionCaisse } = db();
  const where = { id: sessionId };
  if (!isGlobal(user)) where.siteId = user.siteId;
  const session = await SessionCaisse.findOne({ where });
  if (!session) throw new CaisseError('Session introuvable', '_form', 404);
  if (session.statut !== 'CLOTUREE') throw new CaisseError("Cette session n'est pas en attente de validation");
  await session.update({ statut: 'VALIDEE', valideParId: user.id, valideLe: new Date() });
  return session;
}

module.exports = {
  COUPURES,
  CaisseError,
  lireComptage,
  caissesOuvrables,
  peutOuvrir,
  sessionOuverte,
  dernierFond,
  ouvrir,
  etat,
  ajouterMouvement,
  annulerMouvement,
  verrouillerSessionOuverte,
  cloturer,
  valider,
};
