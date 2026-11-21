/**
 * Paiements de commande : acompte, paiements successifs, solde, remboursement.
 * Chaque écriture est un mouvement de la session de caisse ouverte par l'utilisateur.
 * Ordre des verrous : session de caisse, puis commande (identique à l'annulation depuis la caisse).
 */
const { parseFCFA, formatFCFA } = require('../utils/money');

const db = () => require('../models');

const NATURE_LABELS = {
  ACOMPTE: 'Acompte',
  PAIEMENT: 'Paiement',
  SOLDE: 'Solde',
  REMBOURSEMENT: 'Remboursement',
};

const STATUT_PAIEMENT_LABELS = {
  NON_PAYEE: 'Non payée',
  ACOMPTE: 'Acompte',
  PAYEE: 'Payée',
  A_REMBOURSER: 'À rembourser',
};

function erreur(errors, status = 422) {
  const { CommandeError } = require('./commande.service');
  return new CommandeError(errors, status);
}

/** Session ouverte de l'utilisateur, verrouillée, sur le site de la commande. */
async function sessionPourCommande(transaction, user, commande) {
  const { SessionCaisse } = db();
  const session = await SessionCaisse.findOne({
    where: { userOuvertId: user.id },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!session) throw erreur({ montant: 'Ouvrez votre caisse pour encaisser ou rembourser' });
  if (session.siteId !== commande.siteId)
    throw erreur({ montant: 'Votre caisse ouverte appartient à un autre site que la commande' });
  return session;
}

function lireMontant(v) {
  const montant = parseFCFA(v);
  if (!montant || montant <= 0) throw erreur({ montant: 'Saisissez un montant supérieur à 0' });
  return montant;
}

async function lireMode(modePaiementId, transaction) {
  const { ModePaiement } = db();
  const mode = await ModePaiement.findOne({ where: { id: Number(modePaiementId) || 0, actif: true }, transaction });
  if (!mode) throw erreur({ modePaiementId: 'Choisissez un mode de paiement' });
  return mode;
}

/**
 * Écrit un paiement (sens +1) ou un remboursement (sens -1) dans une transaction existante.
 * La commande doit déjà être verrouillée par l'appelant.
 */
async function ecrire(transaction, { user, session, commande, sens, montant, mode, nature, reference }) {
  const { Mouvement, CommandePaiement, CommandeEvenement } = db();
  if (sens < 0 && mode.estEspeces) {
    const { etat } = require('./caisse.service');
    const { especesTheoriques } = await etat(session, { transaction });
    if (montant > especesTheoriques)
      throw erreur({ montant: `Espèces insuffisantes en caisse (${formatFCFA(especesTheoriques)})` });
  }
  const mouvement = await Mouvement.create(
    {
      sessionId: session.id,
      type: sens > 0 ? 'ENCAISSEMENT' : 'REMBOURSEMENT',
      sens,
      montant,
      modePaiementId: mode.id,
      estEspeces: mode.estEspeces,
      motif: `${NATURE_LABELS[nature]} ${commande.numero}`,
      reference: reference || commande.numero,
      userId: user.id,
    },
    { transaction },
  );
  const paiement = await CommandePaiement.create(
    {
      commandeId: commande.id,
      mouvementId: mouvement.id,
      sessionId: session.id,
      sens,
      montant,
      modePaiementId: mode.id,
      nature,
      userId: user.id,
    },
    { transaction },
  );
  await commande.update({ montantPaye: commande.montantPaye + sens * montant }, { transaction });
  if (sens > 0) {
    const documents = require('./document.service');
    await documents.emettreRecu(transaction, { commande, paiement, mode, user });
    await documents.assurerFacture(transaction, commande, user);
  }
  await CommandeEvenement.create(
    {
      commandeId: commande.id,
      type: sens > 0 ? 'PAIEMENT' : 'REMBOURSEMENT',
      detail: `${NATURE_LABELS[nature]} ${formatFCFA(montant)} · ${mode.libelle}`,
      userId: user.id,
    },
    { transaction },
  );
  return paiement;
}

/** Nature d'un encaissement selon ce qu'il reste à payer. */
function natureEncaissement(commande, montant) {
  const reste = commande.total - commande.montantPaye;
  if (montant < reste) return commande.montantPaye === 0 ? 'ACOMPTE' : 'PAIEMENT';
  return commande.montantPaye === 0 ? 'PAIEMENT' : 'SOLDE';
}

/** Acompte saisi à la création : appelé dans la transaction de création. */
async function acompteInitial(transaction, user, commande, body) {
  if (String(body.acompte ?? '').trim() === '') return null;
  try {
    const montant = lireMontant(body.acompte);
    if (montant > commande.total) throw erreur({ montant: 'L’acompte dépasse le total de la commande' });
    const mode = await lireMode(body.modePaiementId, transaction);
    const session = await sessionPourCommande(transaction, user, commande);
    return await ecrire(transaction, {
      user,
      session,
      commande,
      sens: 1,
      montant,
      mode,
      nature: natureEncaissement(commande, montant),
    });
  } catch (err) {
    // Sur le formulaire de commande, le champ s'appelle « acompte ».
    if (err.errors && err.errors.montant) err.errors = { acompte: err.errors.montant };
    throw err;
  }
}

async function encaisser(user, commandeId, body) {
  const { sequelize } = db();
  const { charger } = require('./commande.service');
  const montant = lireMontant(body.montant);
  return sequelize.transaction(async (transaction) => {
    const mode = await lireMode(body.modePaiementId, transaction);
    const apercu = await charger(user, commandeId, { transaction });
    const session = await sessionPourCommande(transaction, user, apercu);
    const commande = await charger(user, commandeId, { transaction, lock: true });
    if (commande.statut === 'ANNULEE') throw erreur('Commande annulée : aucun encaissement possible');
    const reste = commande.total - commande.montantPaye;
    if (reste <= 0) throw erreur('Cette commande est déjà entièrement payée');
    if (montant > reste) throw erreur({ montant: `Le montant dépasse le reste à payer (${formatFCFA(reste)})` });
    const paiement = await ecrire(transaction, {
      user,
      session,
      commande,
      sens: 1,
      montant,
      mode,
      nature: natureEncaissement(commande, montant),
    });
    return { commande, paiement };
  });
}

async function rembourser(user, commandeId, body) {
  const { sequelize } = db();
  const { charger } = require('./commande.service');
  const montant = lireMontant(body.montant);
  return sequelize.transaction(async (transaction) => {
    const mode = await lireMode(body.modePaiementId, transaction);
    const apercu = await charger(user, commandeId, { transaction });
    const session = await sessionPourCommande(transaction, user, apercu);
    const commande = await charger(user, commandeId, { transaction, lock: true });
    if (commande.statut !== 'ANNULEE') throw erreur('Seule une commande annulée peut être remboursée');
    if (montant > commande.montantPaye)
      throw erreur({ montant: `Le remboursement dépasse le montant encaissé (${formatFCFA(commande.montantPaye)})` });
    const paiement = await ecrire(transaction, {
      user,
      session,
      commande,
      sens: -1,
      montant,
      mode,
      nature: 'REMBOURSEMENT',
    });
    return { commande, paiement };
  });
}

/** Annule un paiement : contre-passation dans la session (encore ouverte) où il a été encaissé. */
async function annuler(user, commandeId, paiementId, motif) {
  const { CommandePaiement } = db();
  const { charger } = require('./commande.service');
  const caisse = require('./caisse.service');
  const commande = await charger(user, commandeId);
  const paiement = await CommandePaiement.findOne({ where: { id: paiementId, commandeId: commande.id } });
  if (!paiement) throw erreur('Paiement introuvable', 404);
  if (paiement.annule) throw erreur('Ce paiement est déjà annulé');
  if (paiement.userId !== user.id) throw erreur('Seule la personne qui a encaissé peut annuler ce paiement');
  try {
    await caisse.annulerMouvement(user, paiement.sessionId, paiement.mouvementId, motif);
  } catch (err) {
    if (err instanceof caisse.CaisseError) {
      const msg =
        err.message === 'Cette session est clôturée : aucune écriture possible'
          ? 'La caisse de ce paiement est clôturée : faites un remboursement ou une correction par le gérant'
          : err.message;
      throw erreur(err.field === 'motif' ? { motif: msg } : msg);
    }
    throw err;
  }
  return { commande, paiement };
}

module.exports = {
  NATURE_LABELS,
  STATUT_PAIEMENT_LABELS,
  acompteInitial,
  encaisser,
  rembourser,
  annuler,
};
