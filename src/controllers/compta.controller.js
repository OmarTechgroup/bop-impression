const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const { Site } = require('../models');
const compta = require('../services/compta.service');
const bilans = require('../services/bilan.service');
const { lirePeriode } = require('../services/rapport.service');
const { isGlobal } = require('../config/permissions');
const env = require('../config/env');
const { formatAmount } = require('../utils/money');

const ONGLETS = { resultat: 'Compte de résultat', tresorerie: 'Trésorerie', balance: 'Balance', journal: 'Journal' };

async function contexte(req) {
  const periode = lirePeriode({ periode: 'mois', ...req.query });
  const siteId = compta.siteDe(req.user, req.query);
  const sites = isGlobal(req.user) ? await Site.findAll({ order: [['nom', 'ASC']] }) : [];
  const siteNom = siteId
    ? isGlobal(req.user)
      ? (sites.find((s) => s.id === siteId) || {}).nom
      : (req.user.site && req.user.site.nom) || ''
    : 'Tous les sites';
  return { periode, siteId, sites, siteNom };
}

/** Page principale : bilans de la semaine, du mois, de l'année. Le détail comptable reste sous `?vue=`. */
async function index(req, res) {
  if (ONGLETS[req.query.vue]) return detail(req, res);
  const ctx = await contexte(req);
  const b = await bilans.bilan(ctx.siteId, req.query);
  // Bilan annuel (section 2) : année choisie, sinon celle de la période affichée
  const annee = /^\d{4}$/.test(req.query.annee || '') ? Number(req.query.annee) : Number(b.periode.du.slice(0, 4));
  // Trois vues séparées : période (par défaut), annuel, comptable
  const section = ['annuel', 'comptable'].includes(req.query.section) ? req.query.section : 'periode';
  let an = null;
  if (section === 'annuel') {
    an =
      b.periode.vue === 'annee' && Number(b.periode.du.slice(0, 4)) === annee
        ? b
        : await bilans.bilan(ctx.siteId, { bilan: 'annee', date: `${annee}-01-01` });
  }
  return res.render('pages/comptabilite/bilan', {
    pageTitle: 'Comptabilité',
    ...ctx,
    b,
    an,
    annee,
    section,
    vues: bilans.VUES,
    query: req.query,
  });
}

/** Détail comptable (SYSCOHADA) : compte de résultat, trésorerie, balance, journal. */
async function detail(req, res) {
  const ctx = await contexte(req);
  const onglet = ONGLETS[req.query.vue] ? req.query.vue : 'resultat';
  const ecritures = await compta.journal(ctx.siteId, ctx.periode.du, ctx.periode.au);
  const bal = compta.balance(ecritures);
  res.render('pages/comptabilite/index', {
    pageTitle: 'Comptabilité',
    ...ctx,
    onglet,
    onglets: ONGLETS,
    journaux: compta.JOURNAUX,
    ecritures,
    bal,
    res: compta.resultat(bal),
    remises: await compta.remises(ctx.siteId, ctx.periode.du, ctx.periode.au),
    treso: onglet === 'tresorerie' ? await compta.tresorerie(ctx.siteId, ctx.periode.du, ctx.periode.au) : null,
    query: req.query,
  });
}

function envoyerCsv(res, nom, contenu) {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${nom}"`);
  res.set('Cache-Control', 'private, no-store');
  res.send(contenu);
}

async function exportJournal(req, res) {
  const { periode, siteId } = await contexte(req);
  envoyerCsv(
    res,
    `journal_${periode.du}_${periode.au}.csv`,
    compta.journalCsv(await compta.journal(siteId, periode.du, periode.au)),
  );
}

async function exportBalance(req, res) {
  const { periode, siteId } = await contexte(req);
  envoyerCsv(
    res,
    `balance_${periode.du}_${periode.au}.csv`,
    compta.balanceCsv(compta.balance(await compta.journal(siteId, periode.du, periode.au))),
  );
}

/** Compte de résultat simplifié en PDF. */
async function resultatPdf(req, res) {
  const { periode, siteId, siteNom } = await contexte(req);
  const r = compta.resultat(compta.balance(await compta.journal(siteId, periode.du, periode.au)));
  const remises = await compta.remises(siteId, periode.du, periode.au);
  res.set('Content-Type', 'application/pdf');
  res.set(
    'Content-Disposition',
    `${req.query.dl === '1' ? 'attachment' : 'inline'}; filename="compte-de-resultat_${periode.du}_${periode.au}.pdf"`,
  );
  res.set('Cache-Control', 'private, no-store');
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 30, left: 50, right: 50 },
    info: { Title: 'Compte de résultat', Author: env.appName },
  });
  doc.pipe(res);
  const logo = path.join(__dirname, '..', '..', 'public', 'img', 'logo-bop.png');
  if (fs.existsSync(logo)) doc.image(logo, 50, 36, { height: 46 });
  doc.font('Helvetica-Bold').fontSize(18).fillColor('#0B1F44').text('Compte de résultat simplifié', 100, 40);
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#1F56A6')
    .text(`${env.appName} · ${siteNom} · ${periode.libelle}`, 100, 62);
  for (let i = 0; i < 3; i++) doc.rect(50, 92 + i * 4, 495, 2).fill('#F28130');
  let y = 116;
  const ligne = (lib, montant, { fort = false, couleur = '#0F172A', retrait = 0 } = {}) => {
    if (fort) doc.rect(50, y - 4, 495, 20).fill('#F5F7FB');
    doc
      .font(fort ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(fort ? 10.5 : 9.5)
      .fillColor('#0F172A')
      .text(lib, 58 + retrait, y, { width: 360 });
    doc
      .font('Helvetica-Bold')
      .fillColor(couleur)
      .text(`${formatAmount(montant)} F`, 400, y, { width: 137, align: 'right' });
    y += fort ? 22 : 17;
  };
  ligne('PRODUITS', r.totalProduits, { fort: true });
  r.produits.forEach((c) => ligne(`${c.compte} · ${c.libelle}`, c.montant, { retrait: 12 }));
  y += 8;
  ligne('CHARGES', r.totalCharges, { fort: true });
  r.charges.forEach((c) => ligne(`${c.compte} · ${c.libelle}`, c.montant, { retrait: 12 }));
  y += 10;
  doc.rect(50, y - 6, 495, 28).fill(r.resultat >= 0 ? '#E3F5EC' : '#FDECEA');
  ligne(r.resultat >= 0 ? 'RÉSULTAT (BÉNÉFICE)' : 'RÉSULTAT (PERTE)', r.resultat, {
    couleur: r.resultat >= 0 ? '#0F7B4F' : '#B42318',
  });
  y += 16;
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#475569')
    .text(
      `Pour information : remises accordées sur la période ${formatAmount(remises)} F. Document généré automatiquement à partir des opérations enregistrées (ventes, encaissements, dépenses, écarts de caisse) ; il ne remplace pas les états financiers établis par un expert-comptable.`,
      50,
      y,
      { width: 495 },
    );
  doc.end();
}

module.exports = { index, exportJournal, exportBalance, resultatPdf };
