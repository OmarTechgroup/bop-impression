/**
 * Devis, factures et reçus. Numérotation par site et par année (DEV/FAC/REC-<site>-<année>-<n°>).
 * Le contenu est figé à l'émission : le PDF est reconstruit à l'identique à partir de cet instantané.
 */
const crypto = require('crypto');
const env = require('../config/env');
const { formatFCFA } = require('../utils/money');

const db = () => require('../models');

const TYPE_LABELS = { DEVIS: 'Devis', FACTURE: 'Facture', RECU: 'Reçu' };
const VALIDITE_LIEN_JOURS = 60;

class DocumentError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}

/** Ventilation TVA à partir d'un montant TTC (prix TTC dans tout le logiciel). */
function ventilerTva(ttc, site) {
  if (!site.tvaActive) return null;
  const taux = Number(site.tvaTaux) || 0;
  const ht = Math.round(ttc / (1 + taux / 100));
  return { taux, ht, tva: ttc - ht, ttc };
}

async function instantane(transaction, commande, user) {
  const { CommandeLigne, Site, Client } = db();
  const [lignes, site, client] = await Promise.all([
    CommandeLigne.findAll({ where: { commandeId: commande.id }, order: [['ordre', 'ASC']], transaction }),
    Site.findByPk(commande.siteId, { transaction }),
    commande.clientId ? Client.findByPk(commande.clientId, { transaction }) : null,
  ]);
  return {
    emetteur: {
      nom: env.appName,
      site: site.nom,
      adresse: site.adresse,
      telephone: site.telephone,
      email: site.email,
      ninea: site.ninea,
      rccm: site.rccm,
      pied: site.piedFacture,
    },
    client: {
      nom: commande.clientNom,
      telephone: commande.clientTelephone,
      adresse: client ? client.adresse : null,
      email: client ? client.email : null,
      type: commande.typeClient,
    },
    commande: { id: commande.id, numero: commande.numero, dateLivraison: commande.dateLivraison },
    lignes: lignes.map((l) => ({
      designation: l.designation,
      detail:
        l.modeTarif === 'M2'
          ? `${String(l.largeur).replace('.', ',')} × ${String(l.hauteur).replace('.', ',')} ${l.uniteMesure} = ${String(l.surface).replace('.', ',')} m²`
          : l.unite,
      options: (l.options || []).map((o) => `+ ${o.libelle}`),
      quantite: l.quantite,
      prixUnitaire: l.prixUnitaire,
      total: l.total,
    })),
    total: commande.total,
    totalBase: commande.totalBase,
    tva: ventilerTva(commande.total, site),
    emisPar: `${user.prenom} ${user.nom}`.trim(),
  };
}

async function emettre(transaction, { type, commande, user, contenu, montant, paiementId = null }) {
  const { Document, Sequence, Site } = db();
  const site = await Site.findByPk(commande.siteId, { transaction });
  const annee = new Date().getFullYear();
  const n = await Sequence.prochain({ siteId: site.id, type: Document.PREFIXES[type], annee, transaction });
  return Document.create(
    {
      type,
      numero: `${Document.PREFIXES[type]}-${site.code}-${annee}-${String(n).padStart(5, '0')}`,
      siteId: site.id,
      commandeId: commande.id,
      paiementId,
      userId: user.id,
      montant,
      contenu,
      jeton: crypto.randomBytes(32).toString('hex'),
      jetonExpireLe: new Date(Date.now() + VALIDITE_LIEN_JOURS * 86400000),
    },
    { transaction },
  );
}

/**
 * Garantit une facture à jour : en émet une s'il n'y en a pas, ou la remplace si le total a changé.
 * `seulementSiExistante` : après une modification, ne crée rien si aucune facture n'avait été émise.
 */
async function assurerFacture(transaction, commande, user, { seulementSiExistante = false } = {}) {
  const { Document } = db();
  const actuelle = await Document.findOne({
    where: { commandeId: commande.id, type: 'FACTURE', statut: 'EMIS' },
    transaction,
  });
  if (!actuelle && seulementSiExistante) return null;
  if (actuelle && actuelle.montant === commande.total) return actuelle;
  const nouvelle = await emettre(transaction, {
    type: 'FACTURE',
    commande,
    user,
    contenu: await instantane(transaction, commande, user),
    montant: commande.total,
  });
  if (actuelle) {
    await actuelle.update(
      { statut: 'ANNULE', remplaceParId: nouvelle.id, motifAnnulation: `Remplacée par ${nouvelle.numero}` },
      { transaction },
    );
  }
  return nouvelle;
}

async function emettreRecu(transaction, { commande, paiement, mode, user }) {
  const base = await instantane(transaction, commande, user);
  return emettre(transaction, {
    type: 'RECU',
    commande,
    user,
    paiementId: paiement.id,
    montant: paiement.montant,
    contenu: {
      ...base,
      lignes: undefined,
      paiement: {
        montant: paiement.montant,
        mode: mode.libelle,
        nature: paiement.nature,
        cumul: commande.montantPaye,
        reste: Math.max(0, commande.total - commande.montantPaye),
      },
    },
  });
}

async function annulerRecu(transaction, paiementId, motif) {
  const { Document } = db();
  const recu = await Document.findOne({ where: { paiementId, statut: 'EMIS' }, transaction });
  if (recu)
    await recu.update(
      { statut: 'ANNULE', motifAnnulation: `Paiement annulé · ${motif}`.slice(0, 255) },
      { transaction },
    );
}

async function annulerPourCommande(transaction, commande, motif) {
  const { Document } = db();
  const docs = await Document.findAll({
    where: { commandeId: commande.id, statut: 'EMIS', type: ['DEVIS', 'FACTURE'] },
    transaction,
  });
  for (const d of docs) await d.update({ statut: 'ANNULE', motifAnnulation: motif }, { transaction });
}

/** Émission manuelle depuis la fiche commande. */
async function emettreManuel(user, commandeId, type) {
  const { sequelize, Document } = db();
  const { charger } = require('./commande.service');
  if (!['DEVIS', 'FACTURE'].includes(type)) throw new DocumentError('Type de document invalide');
  return sequelize.transaction(async (transaction) => {
    const commande = await charger(user, commandeId, { transaction, lock: true });
    if (commande.statut === 'ANNULEE') throw new DocumentError('Commande annulée : aucun document à émettre');
    if (type === 'FACTURE') {
      const existante = await Document.findOne({
        where: { commandeId: commande.id, type: 'FACTURE', statut: 'EMIS', montant: commande.total },
        transaction,
      });
      if (existante) return { document: existante, nouveau: false };
      return { document: await assurerFacture(transaction, commande, user), nouveau: true };
    }
    if (!['EN_COURS', 'PRETE'].includes(commande.statut))
      throw new DocumentError('Un devis ne s’émet que pour une commande en cours ou prête');
    const contenu = await instantane(transaction, commande, user);
    const document = await emettre(transaction, { type, commande, user, contenu, montant: commande.total });
    return { document, nouveau: true };
  });
}

/** Documents visibles : ceux des commandes visibles par l'utilisateur. */
function documentInclude(user) {
  const { Commande } = db();
  const { commandeScope } = require('./commande.service');
  return {
    model: Commande,
    as: 'commande',
    where: commandeScope(user),
    attributes: ['id', 'numero', 'userId', 'clientNom', 'clientTelephone'],
  };
}

async function chargerVisible(user, id) {
  const { Document } = db();
  const document = await Document.findOne({ where: { id }, include: [documentInclude(user)] });
  if (!document) throw new DocumentError('Document introuvable', 404);
  return document;
}

async function parJeton(jeton) {
  const { Document } = db();
  if (!/^[a-f0-9]{64}$/.test(String(jeton || ''))) return null;
  const document = await Document.findOne({ where: { jeton } });
  if (!document || document.jetonExpireLe < new Date()) return null;
  return document;
}

function lienPublic(document) {
  return new URL(`/d/${document.jeton}`, env.appUrl).toString();
}

/** Numéro WhatsApp international (Sénégal par défaut) ou null. */
function numeroWhatsApp(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 9 && /^[37]/.test(d)) d = `221${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

function messagePartage(document) {
  const c = document.contenu;
  const libelle = TYPE_LABELS[document.type].toLowerCase();
  const montant =
    document.type === 'RECU'
      ? `reçu de ${formatFCFA(document.montant)}`
      : `d'un montant de ${formatFCFA(document.montant)}`;
  return `Bonjour ${c.client.nom}, voici votre ${libelle} ${document.numero} (${montant}) de ${c.emetteur.nom} : ${lienPublic(document)}`;
}

function lienWhatsApp(document) {
  const num = numeroWhatsApp(document.contenu.client.telephone);
  const text = encodeURIComponent(messagePartage(document));
  return num ? `https://wa.me/${num}?text=${text}` : `https://wa.me/?text=${text}`;
}

module.exports = {
  TYPE_LABELS,
  DocumentError,
  ventilerTva,
  assurerFacture,
  emettreRecu,
  annulerRecu,
  annulerPourCommande,
  emettreManuel,
  documentInclude,
  chargerVisible,
  parJeton,
  lienPublic,
  numeroWhatsApp,
  messagePartage,
  lienWhatsApp,
};
