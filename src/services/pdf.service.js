/**
 * Rendu PDF A4 des devis, factures et reçus (pdfkit, polices standard Helvetica).
 * Toutes les données viennent de l'instantané du document ; `situation` (facture) est calculée à la volée.
 */
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const { formatAmount } = require('../utils/money');

const COLORS = {
  navy: '#0B1F44',
  brand: '#1F56A6',
  accent: '#F28130',
  ink: '#0F172A',
  muted: '#475569',
  line: '#E2E8F0',
  canvas: '#F5F7FB',
};
const LOGO = path.join(__dirname, '..', '..', 'public', 'img', 'logo-bop.png');
const TITRES = { DEVIS: 'DEVIS', FACTURE: 'FACTURE', RECU: 'REÇU' };
const NATURES = { ACOMPTE: 'Acompte', PAIEMENT: 'Paiement', SOLDE: 'Solde', REMBOURSEMENT: 'Remboursement' };

const F = (n) => `${formatAmount(n)} F`;
const dateFr = (d, opts = { dateStyle: 'long' }) =>
  new Intl.DateTimeFormat('fr-FR', { ...opts, timeZone: 'Africa/Dakar' }).format(new Date(d));

function enTete(doc, document) {
  const c = document.contenu;
  const top = 40;
  if (fs.existsSync(LOGO)) doc.image(LOGO, 40, top, { height: 62 });
  doc
    .fillColor(COLORS.navy)
    .font('Helvetica-Bold')
    .fontSize(14)
    .text(c.emetteur.nom.toUpperCase(), 100, top + 4, { width: 240 });
  doc.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted);
  const lignes = [
    c.emetteur.site,
    c.emetteur.adresse,
    [c.emetteur.telephone, c.emetteur.email].filter(Boolean).join(' · '),
    [c.emetteur.ninea && `NINEA ${c.emetteur.ninea}`, c.emetteur.rccm && `RCCM ${c.emetteur.rccm}`]
      .filter(Boolean)
      .join(' · '),
  ].filter(Boolean);
  doc.text(lignes.join('\n'), 100, top + 22, { width: 250, lineGap: 1 });

  doc
    .font('Helvetica-Bold')
    .fontSize(24)
    .fillColor(COLORS.navy)
    .text(TITRES[document.type], 330, top, { width: 225, align: 'right' });
  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor(COLORS.brand)
    .text(document.numero, 330, top + 30, { width: 225, align: 'right' });
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text(`Émis le ${dateFr(document.createdAt)}`, 330, top + 45, { width: 225, align: 'right' })
    .text(`Commande ${c.commande.numero}`, 330, top + 57, { width: 225, align: 'right' });

  // Rayures orange de la charte
  for (let i = 0; i < 3; i++) doc.rect(40, top + 82 + i * 5, 515, 2.5).fill(COLORS.accent);
  return top + 105;
}

function blocClient(doc, document, y) {
  const c = document.contenu.client;
  doc.roundedRect(40, y, 260, 70, 6).fill(COLORS.canvas);
  doc
    .fillColor(COLORS.muted)
    .font('Helvetica')
    .fontSize(8)
    .text(document.type === 'RECU' ? 'REÇU DE' : 'CLIENT', 52, y + 10);
  doc
    .fillColor(COLORS.ink)
    .font('Helvetica-Bold')
    .fontSize(11)
    .text(c.nom, 52, y + 22, { width: 236 });
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text([c.telephone, c.email, c.adresse].filter(Boolean).join('\n') || ' ', 52, doc.y + 2, { width: 236 });
  const lv = document.contenu.commande.dateLivraison;
  if (lv && document.type !== 'RECU') {
    doc
      .fillColor(COLORS.muted)
      .fontSize(8)
      .text('LIVRAISON PRÉVUE', 330, y + 10, { width: 225, align: 'right' })
      .fillColor(COLORS.ink)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(dateFr(`${lv}T12:00:00Z`), 330, y + 22, { width: 225, align: 'right' });
  }
  return y + 88;
}

const COLS = [
  { key: 'designation', label: 'Désignation', x: 40, w: 205, align: 'left' },
  { key: 'detail', label: 'Détail', x: 250, w: 110, align: 'left' },
  { key: 'quantite', label: 'Qté', x: 362, w: 40, align: 'right' },
  { key: 'prixUnitaire', label: 'Prix unit.', x: 405, w: 70, align: 'right' },
  { key: 'total', label: 'Montant', x: 478, w: 77, align: 'right' },
];

function enteteTableau(doc, y) {
  doc.rect(40, y, 515, 22).fill(COLORS.navy);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
  for (const c of COLS) doc.text(c.label, c.x + 6, y + 7, { width: c.w - 12, align: c.align });
  return y + 22;
}

function tableau(doc, lignes, y) {
  y = enteteTableau(doc, y);
  lignes.forEach((l, i) => {
    const designation = [l.designation, ...(l.options || [])].join('\n');
    doc.font('Helvetica').fontSize(9);
    const h =
      Math.max(
        doc.heightOfString(designation, { width: COLS[0].w - 12 }),
        doc.heightOfString(l.detail || '', { width: COLS[1].w - 12 }),
      ) + 12;
    if (y + h > 760) {
      doc.addPage();
      y = enteteTableau(doc, 40);
    }
    if (i % 2 === 1) doc.rect(40, y, 515, h).fill(COLORS.canvas);
    doc
      .fillColor(COLORS.ink)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(l.designation, COLS[0].x + 6, y + 6, { width: COLS[0].w - 12 });
    if (l.options && l.options.length)
      doc
        .font('Helvetica')
        .fillColor(COLORS.muted)
        .fontSize(8)
        .text(l.options.join('\n'), COLS[0].x + 6, doc.y, { width: COLS[0].w - 12 });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(COLORS.muted)
      .text(l.detail || '', COLS[1].x + 6, y + 6, { width: COLS[1].w - 12 });
    doc.fillColor(COLORS.ink);
    doc.text(String(l.quantite), COLS[2].x + 6, y + 6, { width: COLS[2].w - 12, align: 'right' });
    doc.text(formatAmount(l.prixUnitaire), COLS[3].x + 6, y + 6, { width: COLS[3].w - 12, align: 'right' });
    doc
      .font('Helvetica-Bold')
      .text(formatAmount(l.total), COLS[4].x + 6, y + 6, { width: COLS[4].w - 12, align: 'right' });
    y += h;
    doc.moveTo(40, y).lineTo(555, y).lineWidth(0.5).strokeColor(COLORS.line).stroke();
  });
  return y + 10;
}

function ligneTotal(doc, y, label, valeur, { fort = false, couleur = COLORS.ink } = {}) {
  doc
    .font(fort ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(fort ? 12 : 9.5)
    .fillColor(fort ? COLORS.navy : COLORS.muted)
    .text(label, 330, y, { width: 130, align: 'right' });
  doc.font('Helvetica-Bold').fillColor(couleur).text(valeur, 465, y, { width: 90, align: 'right' });
  return y + (fort ? 20 : 15);
}

function totaux(doc, document, y, situation) {
  const c = document.contenu;
  if (y > 640) {
    doc.addPage();
    y = 40;
  }
  const remise = (c.totalBase || c.total) - c.total;
  if (remise > 0) {
    y = ligneTotal(doc, y, 'Total aux prix catalogue', F(c.totalBase));
    y = ligneTotal(doc, y, 'Remise accordée', `- ${F(remise)}`);
  }
  if (c.tva) {
    y = ligneTotal(doc, y, 'Total HT', F(c.tva.ht));
    y = ligneTotal(doc, y, `TVA ${String(c.tva.taux).replace('.', ',')} %`, F(c.tva.tva));
  }
  doc.rect(330, y - 2, 225, 26).fill(COLORS.navy);
  doc
    .font('Helvetica-Bold')
    .fontSize(12)
    .fillColor('#FFFFFF')
    .text(c.tva ? 'TOTAL TTC' : 'TOTAL', 340, y + 5, { width: 110 });
  doc.text(F(c.total), 450, y + 5, { width: 97, align: 'right' });
  y += 36;
  if (situation && document.type === 'FACTURE') {
    y = ligneTotal(doc, y, `Payé au ${dateFr(new Date(), { dateStyle: 'short' })}`, F(situation.paye), {
      couleur: '#0F7B4F',
    });
    y = ligneTotal(doc, y, 'Reste à payer', F(situation.reste), {
      fort: true,
      couleur: situation.reste ? '#B42318' : '#0F7B4F',
    });
  }
  if (document.type === 'DEVIS') {
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(COLORS.muted)
      .text('Devis valable 30 jours. Bon pour accord (date et signature) :', 40, y + 6, { width: 280 });
    doc
      .rect(40, y + 22, 260, 50)
      .lineWidth(0.6)
      .strokeColor(COLORS.line)
      .stroke();
    y += 80;
  }
  return y;
}

function corpsRecu(doc, document, y) {
  const p = document.contenu.paiement;
  doc.roundedRect(40, y, 515, 110, 8).fill(COLORS.canvas);
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(COLORS.muted)
    .text('MONTANT REÇU', 60, y + 16);
  doc
    .font('Helvetica-Bold')
    .fontSize(30)
    .fillColor(COLORS.navy)
    .text(F(p.montant), 60, y + 30, { width: 260 });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor(COLORS.ink)
    .text(`${NATURES[p.nature] || 'Paiement'} · ${p.mode}`, 60, y + 72, { width: 260 });
  let yy = y + 18;
  const ligne = (label, val, fort) => {
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text(label, 330, yy, { width: 120, align: 'right' });
    doc
      .font('Helvetica-Bold')
      .fontSize(fort ? 12 : 10)
      .fillColor(fort ? COLORS.navy : COLORS.ink)
      .text(val, 455, yy, { width: 90, align: 'right' });
    yy += 22;
  };
  ligne('Total de la commande', F(document.contenu.total));
  ligne('Total payé à ce jour', F(p.cumul));
  ligne('Reste à payer', F(p.reste), true);
  return y + 130;
}

function filigrane(doc, texte) {
  doc.save();
  doc.rotate(-35, { origin: [297, 421] });
  doc
    .font('Helvetica-Bold')
    .fontSize(90)
    .fillColor('#B42318')
    .opacity(0.12)
    .text(texte, 40, 380, { width: 515, align: 'center' });
  doc.restore();
  doc.opacity(1);
}

function pied(doc, document) {
  const c = document.contenu;
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    if (document.statut === 'ANNULE') filigrane(doc, 'ANNULÉ');
    const bas = 790;
    doc
      .moveTo(40, bas - 8)
      .lineTo(555, bas - 8)
      .lineWidth(0.5)
      .strokeColor(COLORS.line)
      .stroke();
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(COLORS.muted)
      .text(c.emetteur.pied || `${c.emetteur.nom} · merci de votre confiance`, 40, bas - 2, {
        width: 420,
        height: 30,
        lineBreak: true,
      })
      .text(`Page ${i - range.start + 1}/${range.count}`, 470, bas - 2, { width: 85, align: 'right' });
  }
}

/** Écrit le PDF dans un flux (réponse HTTP). */
function rendre(document, stream, { situation } = {}) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 20, left: 40, right: 40 },
    bufferPages: true,
    info: { Title: `${TITRES[document.type]} ${document.numero}`, Author: document.contenu.emetteur.nom },
  });
  doc.pipe(stream);
  let y = enTete(doc, document);
  y = blocClient(doc, document, y);
  if (document.type === 'RECU') {
    y = corpsRecu(doc, document, y);
  } else {
    y = tableau(doc, document.contenu.lignes || [], y);
    y = totaux(doc, document, y, situation);
  }
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor(COLORS.muted)
    .text(`Émis par ${document.contenu.emisPar}`, 40, Math.min(y + 10, 760));
  if (document.statut === 'ANNULE' && document.motifAnnulation)
    doc.fillColor('#B42318').text(`Document annulé : ${document.motifAnnulation}`, 40, doc.y + 2);
  pied(doc, document);
  doc.end();
  return doc;
}

/** Rend le PDF en mémoire (tests, pièce jointe). */
function enBuffer(document, options) {
  const { PassThrough } = require('stream');
  return new Promise((resolve, reject) => {
    const chunks = [];
    const out = new PassThrough();
    out.on('data', (c) => chunks.push(c));
    out.on('end', () => resolve(Buffer.concat(chunks)));
    out.on('error', reject);
    rendre(document, out, options);
  });
}

module.exports = { rendre, enBuffer };
