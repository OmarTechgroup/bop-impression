/**
 * Commandes : lecture du formulaire, calcul des lignes (moteur de prix), numérotation, statuts.
 * Les montants affichés dans le navigateur sont indicatifs : tout est recalculé ici.
 */
const { ownScope } = require('../config/permissions');
const { parseFCFA, formatFCFA } = require('../utils/money');
const pricing = require('./pricing.service');

const db = () => require('../models');

class CommandeError extends Error {
  constructor(errors, status = 422) {
    super(typeof errors === 'string' ? errors : 'Commande invalide');
    this.errors = typeof errors === 'string' ? { _form: errors } : errors;
    this.status = status;
  }
}

const STATUT_LABELS = { EN_COURS: 'En cours', PRETE: 'Prête', LIVREE: 'Livrée', ANNULEE: 'Annulée' };

/** Transitions autorisées : la livraison est définitive, l'annulation aussi. */
const TRANSITIONS = {
  EN_COURS: ['PRETE', 'LIVREE', 'ANNULEE'],
  PRETE: ['EN_COURS', 'LIVREE', 'ANNULEE'],
  LIVREE: [],
  ANNULEE: [],
};

const rows = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
const toIds = (v) =>
  []
    .concat(v ?? [])
    .map((x) => Number.parseInt(x, 10))
    .filter((n) => n > 0);

/** Clients visibles par l'utilisateur. */
function clientScope(user) {
  return ownScope(user, { ownerColumn: 'ownerId' });
}

function commandeScope(user) {
  return ownScope(user, { ownerColumn: 'userId' });
}

/** Résout le client (visible par l'utilisateur) ou un client de passage. */
async function resoudreClient(user, body, transaction) {
  const { Client } = db();
  const clientId = Number.parseInt(body.clientId, 10) || null;
  if (clientId) {
    const client = await Client.findOne({ where: { id: clientId, actif: true, ...clientScope(user) }, transaction });
    if (!client) throw new CommandeError({ clientId: 'Client introuvable' });
    return { clientId: client.id, clientNom: client.nom, clientTelephone: client.telephone, typeClient: client.type };
  }
  const nom = String(body.clientNom || '')
    .trim()
    .slice(0, 160);
  return {
    clientId: null,
    clientNom: nom || 'Client de passage',
    clientTelephone:
      String(body.clientTelephone || '')
        .replace(/\s/g, '')
        .slice(0, 30) || null,
    typeClient: body.typeClient === 'REVENDEUR' ? 'REVENDEUR' : 'PARTICULIER',
  };
}

/** Construit les lignes calculées à partir du formulaire. */
async function construireLignes(body, typeClient, transaction) {
  const { Variante, Produit, OptionProduit } = db();
  const errors = {};
  const lignes = [];
  let i = 0;
  for (const r of rows(body.lignes)) {
    const varianteId = Number.parseInt(r.varianteId, 10) || null;
    const libre = r.libre === '1' || r.varianteId === 'libre';
    if (!varianteId && !libre) continue;
    const k = `lignes.${i}`;
    const quantite = Number(String(r.quantite ?? '').trim());
    if (!Number.isInteger(quantite) || quantite <= 0) errors[`${k}.quantite`] = 'Quantité entière positive';

    let designation;
    let modeTarif;
    let unite;
    let prixBase = null;
    let options = [];
    if (libre) {
      designation = String(r.designation || '')
        .trim()
        .slice(0, 200);
      if (!designation) errors[`${k}.designation`] = 'Désignation obligatoire';
      modeTarif = r.modeTarif === 'M2' ? 'M2' : 'UNITE';
      unite = modeTarif === 'M2' ? 'm²' : 'unité';
    } else {
      const v = await Variante.findOne({
        where: { id: varianteId, actif: true },
        include: [{ model: Produit, as: 'produit', where: { actif: true } }],
        transaction,
      });
      if (!v) {
        errors[`${k}.varianteId`] = "Cet article n'est plus disponible";
        i++;
        continue;
      }
      designation = v.libelle === 'Standard' ? v.produit.nom : `${v.produit.nom} · ${v.libelle}`;
      modeTarif = v.produit.modeTarif;
      unite = v.produit.unite;
      prixBase = pricing.prixDeBase(v, typeClient);
      const choisies = toIds(r.options);
      if (choisies.length) {
        const opts = await OptionProduit.findAll({
          where: { id: choisies, produitId: v.produitId, actif: true },
          transaction,
        });
        options = opts.map((o) => ({
          id: o.id,
          libelle: o.libelle,
          supplement: pricing.supplementOption(o, typeClient),
        }));
      }
    }

    const prixSaisi = String(r.prixUnitaire ?? '').trim();
    const prixUnitaire = prixSaisi === '' ? prixBase : parseFCFA(prixSaisi);
    if (prixUnitaire === null || prixUnitaire === undefined || prixUnitaire < 0)
      errors[`${k}.prixUnitaire`] = 'Prix invalide';

    const uniteMesure = r.uniteMesure === 'cm' ? 'cm' : 'm';
    let calc = null;
    if (!Object.keys(errors).some((e) => e.startsWith(`${k}.`))) {
      try {
        calc = pricing.calculerLigne({
          modeTarif,
          prixUnitaire,
          quantite,
          largeur: r.largeur,
          hauteur: r.hauteur,
          uniteMesure,
          supplements: options.map((o) => o.supplement),
        });
      } catch {
        errors[`${k}.${modeTarif === 'M2' ? 'largeur' : 'quantite'}`] =
          modeTarif === 'M2' ? 'Dimensions invalides' : 'Quantité invalide';
      }
    }
    if (calc) {
      const num = (x) => Number(String(x).replace(',', '.'));
      lignes.push({
        varianteId: libre ? null : varianteId,
        designation,
        modeTarif,
        unite,
        quantite,
        largeur: modeTarif === 'M2' ? num(r.largeur) : null,
        hauteur: modeTarif === 'M2' ? num(r.hauteur) : null,
        uniteMesure: modeTarif === 'M2' ? uniteMesure : null,
        surface: calc.surface,
        prixBase,
        prixUnitaire,
        options,
        montantOptions: calc.montantOptions,
        total: calc.total,
        totalBase:
          prixBase === null
            ? calc.total
            : pricing.calculerLigne({
                modeTarif,
                prixUnitaire: prixBase,
                quantite,
                largeur: r.largeur,
                hauteur: r.hauteur,
                uniteMesure,
                supplements: options.map((o) => o.supplement),
              }).total,
        ordre: i,
      });
    }
    i++;
  }
  if (!lignes.length && !Object.keys(errors).length) errors.lignes = 'Ajoutez au moins une ligne';
  if (Object.keys(errors).length) throw new CommandeError(errors);
  return lignes;
}

function lireDate(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)))
    throw new CommandeError({ dateLivraison: 'Date invalide' });
  return s;
}

async function creer(user, body) {
  const { sequelize, Commande, CommandeLigne, CommandeEvenement, Sequence, Site } = db();
  const { sessionOuverte } = require('./caisse.service');
  const siteId = user.siteId || Number.parseInt(body.siteId, 10) || null;
  const site = siteId ? await Site.findByPk(siteId) : null;
  if (!site) throw new CommandeError({ siteId: 'Choisissez le site de la commande' });
  const session = await sessionOuverte(user);

  return sequelize.transaction(async (transaction) => {
    const client = await resoudreClient(user, body, transaction);
    const lignes = await construireLignes(body, client.typeClient, transaction);
    const annee = new Date().getFullYear();
    const n = await Sequence.prochain({ siteId: site.id, type: 'CMD', annee, transaction });
    const commande = await Commande.create(
      {
        numero: `CMD-${site.code}-${annee}-${String(n).padStart(5, '0')}`,
        siteId: site.id,
        userId: user.id,
        caisseId: session && session.siteId === site.id ? session.caisseId : null,
        ...client,
        dateLivraison: lireDate(body.dateLivraison),
        notes: String(body.notes || '').trim() || null,
        total: lignes.reduce((s, l) => s + l.total, 0),
        totalBase: lignes.reduce((s, l) => s + l.totalBase, 0),
      },
      { transaction },
    );
    await CommandeLigne.bulkCreate(
      lignes.map(({ totalBase: _totalBase, ...l }) => ({ ...l, commandeId: commande.id })),
      { transaction },
    );
    await CommandeEvenement.create(
      { commandeId: commande.id, type: 'CREATION', vers: 'EN_COURS', userId: user.id },
      { transaction },
    );
    await require('./paiement.service').acompteInitial(transaction, user, commande, body);
    return commande;
  });
}

async function charger(user, id, { transaction, lock } = {}) {
  const { Commande } = db();
  const where = { id, ...commandeScope(user) };
  const commande = await Commande.findOne({ where, transaction, lock: lock ? transaction.LOCK.UPDATE : undefined });
  if (!commande) throw new CommandeError('Commande introuvable', 404);
  return commande;
}

async function modifier(user, id, body) {
  const { sequelize, CommandeLigne, CommandeEvenement } = db();
  return sequelize.transaction(async (transaction) => {
    const commande = await charger(user, id, { transaction, lock: true });
    if (commande.statut !== 'EN_COURS') throw new CommandeError('Seule une commande « en cours » peut être modifiée');
    const client = await resoudreClient(user, body, transaction);
    const lignes = await construireLignes(body, client.typeClient, transaction);
    const nouveauTotal = lignes.reduce((s, l) => s + l.total, 0);
    if (nouveauTotal < commande.montantPaye) {
      throw new CommandeError({
        lignes: `Le nouveau total (${formatFCFA(nouveauTotal)}) est inférieur au montant déjà encaissé (${formatFCFA(commande.montantPaye)})`,
      });
    }
    await CommandeLigne.destroy({ where: { commandeId: commande.id }, transaction });
    await CommandeLigne.bulkCreate(
      lignes.map(({ totalBase: _totalBase, ...l }) => ({ ...l, commandeId: commande.id })),
      { transaction },
    );
    const ancienTotal = commande.total;
    await commande.update(
      {
        ...client,
        dateLivraison: lireDate(body.dateLivraison),
        notes: String(body.notes || '').trim() || null,
        total: lignes.reduce((s, l) => s + l.total, 0),
        totalBase: lignes.reduce((s, l) => s + l.totalBase, 0),
      },
      { transaction },
    );
    await require('./document.service').assurerFacture(transaction, commande, user, { seulementSiExistante: true });
    await CommandeEvenement.create(
      {
        commandeId: commande.id,
        type: 'MODIFICATION',
        detail: ancienTotal !== commande.total ? `Total ${ancienTotal} → ${commande.total}` : null,
        userId: user.id,
      },
      { transaction },
    );
    return commande;
  });
}

/**
 * Sortie de stock à la livraison (une seule fois) depuis le dépôt principal du site.
 * Le stock peut devenir négatif : la livraison n'est jamais bloquée, l'écart est signalé.
 */
async function sortirStock(transaction, user, commande) {
  const { CommandeLigne, Depot, CommandeEvenement } = db();
  if (commande.stockConsomme) return { mouvements: 0, negatifs: [] };
  const stock = require('./stock.service');
  const depot = await Depot.findOne({
    where: { siteId: commande.siteId, estPrincipal: true, actif: true },
    transaction,
  });
  const lignes = await CommandeLigne.findAll({ where: { commandeId: commande.id }, transaction });
  let mouvements = 0;
  const negatifs = [];
  if (depot) {
    for (const l of lignes.filter((x) => x.varianteId)) {
      const faits = await stock.consommer(transaction, {
        varianteId: l.varianteId,
        quantite: l.quantite,
        depotId: depot.id,
        userId: user.id,
        reference: commande.numero,
        autoriserNegatif: true,
      });
      mouvements += faits.length;
      for (const m of faits) if (m.stockApres < 0) negatifs.push(m.varianteId);
    }
  }
  await commande.update({ stockConsomme: true }, { transaction });
  if (mouvements) {
    await CommandeEvenement.create(
      {
        commandeId: commande.id,
        type: 'STOCK',
        detail: `${mouvements} sortie(s) de stock${negatifs.length ? ' · stock négatif à régulariser' : ''}`,
        userId: user.id,
      },
      { transaction },
    );
  }
  return { mouvements, negatifs };
}

async function changerStatut(user, id, vers, motif) {
  const { sequelize, CommandeEvenement } = db();
  return sequelize.transaction(async (transaction) => {
    const commande = await charger(user, id, { transaction, lock: true });
    const de = commande.statut;
    if (!(TRANSITIONS[de] || []).includes(vers)) {
      throw new CommandeError(`Passage de « ${STATUT_LABELS[de]} » à « ${STATUT_LABELS[vers] || vers} » impossible`);
    }
    const detail =
      String(motif || '')
        .trim()
        .slice(0, 255) || null;
    if (vers === 'ANNULEE' && !detail) throw new CommandeError({ motif: "Indiquez le motif de l'annulation" });
    await commande.update({ statut: vers }, { transaction });
    await CommandeEvenement.create(
      { commandeId: commande.id, type: 'STATUT', de, vers, detail, userId: user.id },
      { transaction },
    );
    const stock = vers === 'LIVREE' ? await sortirStock(transaction, user, commande) : null;
    const documents = require('./document.service');
    if (vers === 'LIVREE') await documents.assurerFacture(transaction, commande, user);
    if (vers === 'ANNULEE') await documents.annulerPourCommande(transaction, commande, 'Commande annulée');
    if (vers === 'PRETE' && commande.userId !== user.id) {
      await require('./notification.service').notifier(
        [commande.userId],
        {
          type: 'COMMANDE_PRETE',
          titre: `Commande prête : ${commande.numero}`,
          corps: `${commande.clientNom}${commande.resteAPayer() ? ` · reste ${formatFCFA(commande.resteAPayer())}` : ''}`,
          url: `/commandes/${commande.id}`,
        },
        { transaction },
      );
    }
    return { commande, de, stock };
  });
}

module.exports = {
  CommandeError,
  STATUT_LABELS,
  TRANSITIONS,
  clientScope,
  commandeScope,
  creer,
  modifier,
  changerStatut,
  charger,
};
