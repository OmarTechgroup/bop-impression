/**
 * Comptabilité générée à partir des opérations (aucune double saisie). Plan SYSCOHADA simplifié.
 * Chaque écriture est équilibrée (débit = crédit) ; les montants sont des entiers FCFA.
 */
const { Op } = require('sequelize');
const { isGlobal } = require('../config/permissions');
const { ventilerTva } = require('./document.service');

const db = () => require('../models');

const COMPTES = {
  411: 'Clients',
  4431: 'TVA facturée sur prestations',
  521: 'Banque',
  5212: 'Wave',
  5213: 'Orange Money',
  5214: 'Free Money',
  571: 'Caisse (espèces)',
  585: 'Virements de fonds (coffre)',
  601: 'Achats de marchandises',
  6041: 'Matières consommables',
  605: 'Autres achats (eau, électricité)',
  618: 'Transports et déplacements',
  622: 'Locations et charges locatives',
  624: 'Entretien et réparations',
  628: 'Frais de télécommunications',
  658: 'Charges diverses',
  661: 'Rémunérations du personnel',
  706: 'Prestations de services',
  758: 'Produits divers',
};
const COMPTES_TRESORERIE = ['571', '521', '5212', '5213', '5214'];
const MODE_COMPTE = {
  ESPECES: '571',
  WAVE: '5212',
  OM: '5213',
  FREE: '5214',
  CARTE: '521',
  CHEQUE: '521',
  VIREMENT: '521',
};
const JOURNAUX = { VT: 'Ventes', TR: 'Trésorerie', AC: 'Achats et charges', OD: 'Opérations diverses' };
const DEBUT_HISTOIRE = '2000-01-01';

const compteMode = (mode) => MODE_COMPTE[mode && mode.code] || '521';
const libelleCompte = (c) => COMPTES[c] || `Compte ${c}`;
const plage = (du, au) => ({
  [Op.gte]: new Date(`${du}T00:00:00Z`),
  [Op.lt]: new Date(new Date(`${au}T00:00:00Z`).getTime() + 86400000),
});
const jour = (d) => new Date(d).toISOString().slice(0, 10);

/** Site imposé : gérant = son site ; admin = filtre facultatif. */
function siteDe(user, q = {}) {
  return isGlobal(user) ? Number.parseInt(q.siteId, 10) || null : user.siteId;
}

function ecriture(date, journal, piece, libelle, lignes) {
  const l = lignes.filter((x) => x.debit || x.credit);
  const d = l.reduce((s, x) => s + (x.debit || 0), 0);
  const c = l.reduce((s, x) => s + (x.credit || 0), 0);
  if (d !== c) throw new Error(`Écriture déséquilibrée ${piece} : ${d} ≠ ${c}`);
  return {
    date,
    journal,
    piece,
    libelle,
    lignes: l.map((x) => ({
      compte: String(x.compte),
      libelle: libelleCompte(x.compte),
      debit: x.debit || 0,
      credit: x.credit || 0,
    })),
  };
}

/** Toutes les écritures de la période, triées par date puis pièce. */
async function journal(siteId, du, au) {
  const {
    Commande,
    Site,
    Mouvement,
    SessionCaisse,
    ModePaiement,
    CommandePaiement,
    Depense,
    CategorieDepense,
    Caisse,
  } = db();
  const siteWhere = siteId ? { siteId } : {};
  const sites = new Map((await Site.findAll()).map((s) => [s.id, s]));
  const out = [];

  // Ventes : commandes non annulées
  const commandes = await Commande.findAll({
    where: { ...siteWhere, statut: { [Op.ne]: 'ANNULEE' }, createdAt: plage(du, au), total: { [Op.gt]: 0 } },
    attributes: ['id', 'numero', 'clientNom', 'total', 'siteId', 'createdAt'],
  });
  for (const c of commandes) {
    const tva = ventilerTva(c.total, sites.get(c.siteId) || {});
    out.push(
      ecriture(jour(c.createdAt), 'VT', c.numero, `Vente ${c.clientNom}`, [
        { compte: 411, debit: c.total },
        { compte: 706, credit: tva ? tva.ht : c.total },
        { compte: 4431, credit: tva ? tva.tva : 0 },
      ]),
    );
  }

  // Trésorerie : encaissements, remboursements, apports, remises au coffre (mouvements non annulés)
  const mouvements = await Mouvement.findAll({
    where: { type: ['ENCAISSEMENT', 'REMBOURSEMENT', 'APPORT', 'RETRAIT'], annule: false, createdAt: plage(du, au) },
    include: [
      {
        model: SessionCaisse,
        as: 'session',
        where: siteWhere,
        attributes: ['id', 'siteId'],
        include: [{ model: Caisse, as: 'caisse', attributes: ['code'] }],
      },
      { model: ModePaiement, as: 'mode', attributes: ['code', 'libelle'] },
    ],
  });
  const liens = new Map(
    (
      await CommandePaiement.findAll({
        where: { mouvementId: mouvements.map((m) => m.id) },
        attributes: ['mouvementId'],
      })
    ).map((p) => [p.mouvementId, true]),
  );
  for (const m of mouvements) {
    const tresor = compteMode(m.mode);
    const piece = m.reference || `MVT-${m.id}`;
    const lib = `${m.motif || m.type} · ${m.session.caisse.code}`;
    if (m.type === 'ENCAISSEMENT') {
      // Encaissement lié à une commande : solde le client. Sinon : vente au comptant directe.
      if (liens.has(m.id))
        out.push(
          ecriture(jour(m.createdAt), 'TR', piece, lib, [
            { compte: tresor, debit: m.montant },
            { compte: 411, credit: m.montant },
          ]),
        );
      else {
        const tva = ventilerTva(m.montant, sites.get(m.session.siteId) || {});
        out.push(
          ecriture(jour(m.createdAt), 'TR', piece, `Vente comptant · ${lib}`, [
            { compte: tresor, debit: m.montant },
            { compte: 706, credit: tva ? tva.ht : m.montant },
            { compte: 4431, credit: tva ? tva.tva : 0 },
          ]),
        );
      }
    } else if (m.type === 'REMBOURSEMENT') {
      out.push(
        ecriture(jour(m.createdAt), 'TR', piece, lib, [
          { compte: 411, debit: m.montant },
          { compte: tresor, credit: m.montant },
        ]),
      );
    } else if (m.type === 'APPORT') {
      out.push(
        ecriture(jour(m.createdAt), 'OD', piece, lib, [
          { compte: 571, debit: m.montant },
          { compte: 585, credit: m.montant },
        ]),
      );
    } else {
      out.push(
        ecriture(jour(m.createdAt), 'OD', piece, lib, [
          { compte: 585, debit: m.montant },
          { compte: 571, credit: m.montant },
        ]),
      );
    }
  }

  // Dépenses (module Dépenses, y compris celles payées en caisse)
  const depenses = await Depense.findAll({
    where: { ...siteWhere, statut: 'ACTIVE', dateDepense: { [Op.gte]: du, [Op.lte]: au } },
    include: [
      { model: CategorieDepense, as: 'categorie', attributes: ['nom', 'compte'] },
      { model: ModePaiement, as: 'mode', attributes: ['code'] },
    ],
  });
  for (const d of depenses) {
    out.push(
      ecriture(d.dateDepense, 'AC', d.numero, `${d.libelle}${d.fournisseur ? ` · ${d.fournisseur}` : ''}`, [
        { compte: d.categorie.compte || 658, debit: d.montant },
        { compte: compteMode(d.mode), credit: d.montant },
      ]),
    );
  }

  // Écarts de caisse constatés à la clôture
  const sessions = await SessionCaisse.findAll({
    where: { ...siteWhere, clotureLe: plage(du, au), ecart: { [Op.ne]: 0 } },
    include: [{ model: Caisse, as: 'caisse', attributes: ['code'] }],
  });
  for (const s of sessions) {
    const piece = `CLO-${s.caisse.code}-${s.id}`;
    out.push(
      s.ecart < 0
        ? ecriture(jour(s.clotureLe), 'OD', piece, `Manquant de caisse ${s.caisse.code}`, [
            { compte: 658, debit: -s.ecart },
            { compte: 571, credit: -s.ecart },
          ])
        : ecriture(jour(s.clotureLe), 'OD', piece, `Excédent de caisse ${s.caisse.code}`, [
            { compte: 571, debit: s.ecart },
            { compte: 758, credit: s.ecart },
          ]),
    );
  }

  return out.sort((a, b) => (a.date === b.date ? a.piece.localeCompare(b.piece) : a.date < b.date ? -1 : 1));
}

function balance(ecritures) {
  const m = new Map();
  for (const e of ecritures)
    for (const l of e.lignes) {
      const cur = m.get(l.compte) || { compte: l.compte, libelle: l.libelle, debit: 0, credit: 0 };
      cur.debit += l.debit;
      cur.credit += l.credit;
      m.set(l.compte, cur);
    }
  const comptes = [...m.values()]
    .map((c) => ({ ...c, solde: c.debit - c.credit }))
    .sort((a, b) => a.compte.localeCompare(b.compte));
  return {
    comptes,
    totalDebit: comptes.reduce((s, c) => s + c.debit, 0),
    totalCredit: comptes.reduce((s, c) => s + c.credit, 0),
  };
}

/** Compte de résultat : classes 6 (charges) et 7 (produits). */
function resultat(bal) {
  const produits = bal.comptes
    .filter((c) => c.compte.startsWith('7'))
    .map((c) => ({ ...c, montant: c.credit - c.debit }));
  const charges = bal.comptes
    .filter((c) => c.compte.startsWith('6'))
    .map((c) => ({ ...c, montant: c.debit - c.credit }));
  const totalProduits = produits.reduce((s, c) => s + c.montant, 0);
  const totalCharges = charges.reduce((s, c) => s + c.montant, 0);
  return { produits, charges, totalProduits, totalCharges, resultat: totalProduits - totalCharges };
}

/** Trésorerie : solde d'ouverture (tout l'historique avant la période), entrées, sorties, clôture. */
async function tresorerie(siteId, du, au) {
  const veille = new Date(new Date(`${du}T00:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
  const [avant, pendant] = await Promise.all([
    du > DEBUT_HISTOIRE ? journal(siteId, DEBUT_HISTOIRE, veille) : [],
    journal(siteId, du, au),
  ]);
  const comptes = new Map();
  const get = (c) => {
    if (!comptes.has(c)) comptes.set(c, { compte: c, libelle: libelleCompte(c), ouverture: 0, entrees: 0, sorties: 0 });
    return comptes.get(c);
  };
  for (const e of avant)
    for (const l of e.lignes) if (COMPTES_TRESORERIE.includes(l.compte)) get(l.compte).ouverture += l.debit - l.credit;
  for (const e of pendant)
    for (const l of e.lignes)
      if (COMPTES_TRESORERIE.includes(l.compte)) {
        get(l.compte).entrees += l.debit;
        get(l.compte).sorties += l.credit;
      }
  const lignes = [...comptes.values()]
    .map((c) => ({ ...c, cloture: c.ouverture + c.entrees - c.sorties }))
    .sort((a, b) => a.compte.localeCompare(b.compte));
  const total = (k) => lignes.reduce((s, c) => s + c[k], 0);
  return {
    lignes,
    ouverture: total('ouverture'),
    entrees: total('entrees'),
    sorties: total('sorties'),
    cloture: total('cloture'),
  };
}

/** Remises accordées (information du compte de résultat). */
async function remises(siteId, du, au) {
  const { Commande } = db();
  const rows = await Commande.findAll({
    where: { ...(siteId ? { siteId } : {}), statut: { [Op.ne]: 'ANNULEE' }, createdAt: plage(du, au) },
    attributes: ['total', 'totalBase'],
  });
  return rows.reduce((s, c) => s + Math.max(0, c.totalBase - c.total), 0);
}

/** CSV lisible par Excel (UTF-8 avec BOM, séparateur « ; »). */
function csv(lignes) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const BOM = String.fromCharCode(0xfeff);
  return `${BOM}${lignes.map((l) => l.map(esc).join(';')).join('\r\n')}\r\n`;
}

function journalCsv(ecritures) {
  const rows = [['Date', 'Journal', 'Pièce', 'Compte', 'Intitulé du compte', 'Libellé', 'Débit', 'Crédit']];
  for (const e of ecritures)
    for (const l of e.lignes)
      rows.push([e.date, e.journal, e.piece, l.compte, l.libelle, e.libelle, l.debit || '', l.credit || '']);
  return csv(rows);
}

function balanceCsv(bal) {
  const rows = [['Compte', 'Intitulé', 'Débit', 'Crédit', 'Solde débiteur', 'Solde créditeur']];
  for (const c of bal.comptes)
    rows.push([c.compte, c.libelle, c.debit, c.credit, c.solde > 0 ? c.solde : '', c.solde < 0 ? -c.solde : '']);
  rows.push(['Total', '', bal.totalDebit, bal.totalCredit, '', '']);
  return csv(rows);
}

module.exports = {
  COMPTES,
  COMPTES_TRESORERIE,
  JOURNAUX,
  siteDe,
  journal,
  balance,
  resultat,
  tresorerie,
  remises,
  journalCsv,
  balanceCsv,
};
