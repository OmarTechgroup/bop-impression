/** Export PDF d'un rapport (même contenu que la page /rapports). */
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const env = require('../config/env');
const { formatAmount } = require('../utils/money');

const C = {
  navy: '#0B1F44',
  brand: '#1F56A6',
  accent: '#F28130',
  ink: '#0F172A',
  muted: '#475569',
  line: '#E2E8F0',
  canvas: '#F5F7FB',
  success: '#0F7B4F',
  danger: '#B42318',
};
const LOGO = path.join(__dirname, '..', '..', 'public', 'img', 'logo-bop.png');
const F = (n) => `${formatAmount(n)} F`;

function titre(doc, texte) {
  if (doc.y > 700) doc.addPage();
  doc.moveDown(0.8);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(C.navy).text(texte, 40);
  doc.moveDown(0.3);
}

/** Tableau simple : colonnes [{ label, w, align }], lignes = tableaux de chaînes. */
function tableau(doc, colonnes, lignes, { total } = {}) {
  const x0 = 40;
  let y = doc.y;
  const entete = () => {
    doc.rect(x0, y, 515, 18).fill(C.navy);
    let x = x0;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
    for (const c of colonnes) {
      doc.text(c.label, x + 5, y + 5, { width: c.w - 10, align: c.align || 'left' });
      x += c.w;
    }
    y += 18;
  };
  entete();
  const toutes = total ? [...lignes, total] : lignes;
  toutes.forEach((l, i) => {
    if (y > 770) {
      doc.addPage();
      y = 40;
      entete();
    }
    const fort = total && i === toutes.length - 1;
    if (fort) doc.rect(x0, y, 515, 17).fill(C.canvas);
    else if (i % 2 === 1) doc.rect(x0, y, 515, 17).fill('#FAFBFD');
    let x = x0;
    doc
      .font(fort ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(8.5)
      .fillColor(C.ink);
    colonnes.forEach((c, k) => {
      doc.text(String(l[k] ?? ''), x + 5, y + 4.5, {
        width: c.w - 10,
        align: c.align || 'left',
        lineBreak: false,
        ellipsis: true,
      });
      x += c.w;
    });
    y += 17;
  });
  if (!lignes.length) {
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(C.muted)
      .text('Aucune donnée sur la période.', x0 + 5, y + 4);
    y += 17;
  }
  doc.y = y + 4;
  doc.x = 40;
}

function rendre(data, stream, { auteur } = {}) {
  const { periode, synthese: s, precedent: p } = data;
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 40, bottom: 30, left: 40, right: 40 },
    bufferPages: true,
    info: { Title: `Rapport ${periode.libelle}`, Author: env.appName },
  });
  doc.pipe(stream);

  if (fs.existsSync(LOGO)) doc.image(LOGO, 40, 36, { height: 48 });
  doc.font('Helvetica-Bold').fontSize(18).fillColor(C.navy).text("Rapport d'activité", 90, 40);
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor(C.brand)
    .text(periode.libelle.charAt(0).toUpperCase() + periode.libelle.slice(1), 90, 62);
  doc
    .fontSize(8.5)
    .fillColor(C.muted)
    .text(data.libelleFiltres || ' ', 90, 76, { width: 300 });
  doc
    .fontSize(8)
    .text(
      `${env.appName}\nÉdité le ${new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Dakar' }).format(new Date())}${auteur ? `\npar ${auteur}` : ''}`,
      380,
      42,
      { width: 175, align: 'right' },
    );
  for (let i = 0; i < 3; i++) doc.rect(40, 98 + i * 4, 515, 2).fill(C.accent);
  doc.y = 120;

  // Indicateurs (grille 4 × 2)
  const var_ = (a, b) =>
    b ? `${a >= b ? '+' : ''}${Math.round(((a - b) / Math.abs(b)) * 100)} % vs période préc.` : '';
  const kpis = [
    ["Chiffre d'affaires", F(s.ca), var_(s.ca, p.ca)],
    ['Commandes', String(s.nbCommandes), `panier moyen ${F(s.panierMoyen)}`],
    ['Encaissé net', F(s.encaisseNet), `${s.tauxEncaissement} % du CA`],
    ['Reste à recouvrer', F(s.resteARecouvrer), 'commandes de la période'],
    ['Dépenses', F(s.depenses), var_(s.depenses, p.depenses)],
    ['Bénéfice', F(s.benefice), s.ca ? `marge ${String(s.marge).replace('.', ',')} %` : ''],
    ['Remises accordées', F(s.remises), 'écart aux prix catalogue'],
    ['Remboursements', F(s.rembourse), 'commandes annulées'],
  ];
  kpis.forEach(([l, v, sub], i) => {
    const x = 40 + (i % 4) * 130;
    const y = 120 + Math.floor(i / 4) * 62;
    doc.roundedRect(x, y, 122, 54, 5).fill(i === 0 ? C.navy : C.canvas);
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(i === 0 ? '#BFD4F2' : C.muted)
      .text(l, x + 8, y + 7, { width: 106 });
    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor(i === 0 ? '#FFFFFF' : l === 'Bénéfice' && s.benefice < 0 ? C.danger : C.ink)
      .text(v, x + 8, y + 19, { width: 106 });
    doc
      .font('Helvetica')
      .fontSize(7)
      .fillColor(i === 0 ? '#BFD4F2' : C.muted)
      .text(sub, x + 8, y + 38, { width: 106, lineBreak: false, ellipsis: true });
  });
  doc.y = 250;

  const total = (rows) => rows.reduce((a, r) => a + r.montant, 0);
  titre(doc, 'Encaissements par mode de paiement');
  tableau(
    doc,
    [
      { label: 'Mode', w: 295 },
      { label: 'Opérations', w: 90, align: 'right' },
      { label: 'Montant net', w: 130, align: 'right' },
    ],
    s.parMode.map((x) => [x.libelle, x.nombre, F(x.montant)]),
    { total: ['Total', '', F(total(s.parMode))] },
  );
  titre(doc, 'Encaissements par caisse');
  tableau(
    doc,
    [
      { label: 'Caisse', w: 295 },
      { label: 'Opérations', w: 90, align: 'right' },
      { label: 'Montant net', w: 130, align: 'right' },
    ],
    s.parCaisse.map((x) => [x.libelle, x.nombre, F(x.montant)]),
  );
  titre(doc, 'Encaissements par utilisateur');
  tableau(
    doc,
    [
      { label: 'Utilisateur', w: 295 },
      { label: 'Opérations', w: 90, align: 'right' },
      { label: 'Montant net', w: 130, align: 'right' },
    ],
    s.parUtilisateur.map((x) => [x.libelle, x.nombre, F(x.montant)]),
  );
  titre(doc, 'Dépenses par catégorie');
  tableau(
    doc,
    [
      { label: 'Catégorie', w: 255 },
      { label: 'Compte', w: 60 },
      { label: 'Nombre', w: 70, align: 'right' },
      { label: 'Montant', w: 130, align: 'right' },
    ],
    s.depParCategorie.map((x) => [x.nom, x.compte || '', x.nombre, F(x.montant)]),
    { total: ['Total', '', '', F(s.depenses)] },
  );
  titre(doc, 'Prestations vendues');
  tableau(
    doc,
    [
      { label: 'Prestation', w: 255 },
      { label: 'Quantité', w: 110, align: 'right' },
      { label: 'Part', w: 50, align: 'right' },
      { label: 'CA', w: 100, align: 'right' },
    ],
    s.top
      .slice(0, 25)
      .map((x) => [
        x.designation,
        x.m2 ? `${String(x.surface).replace('.', ',')} m²` : `${x.quantite} ${x.unite || ''}`,
        `${x.part} %`,
        F(x.ca),
      ]),
    { total: ['Total', '', '', F(s.ca)] },
  );
  if (data.evolution.length) {
    titre(doc, 'Évolution');
    tableau(
      doc,
      [
        { label: 'Période', w: 115 },
        { label: 'Ventes', w: 100, align: 'right' },
        { label: 'Encaissé', w: 100, align: 'right' },
        { label: 'Dépenses', w: 100, align: 'right' },
        { label: 'Bénéfice', w: 100, align: 'right' },
      ],
      data.evolution.map((x) => [x.label, F(x.ventes), F(x.encaisse), F(x.depenses), F(x.benefice)]),
    );
  }
  titre(doc, 'Écarts de caisse à la clôture');
  tableau(
    doc,
    [
      { label: 'Clôture', w: 115 },
      { label: 'Caisse', w: 150 },
      { label: 'Caissier', w: 150 },
      { label: 'Écart', w: 100, align: 'right' },
    ],
    s.ecarts.map((e) => [
      new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Dakar' }).format(
        new Date(e.clotureLe),
      ),
      e.caisse.libelle,
      `${e.caissier.prenom} ${e.caissier.nom}`,
      F(e.ecart),
    ]),
  );

  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(C.muted)
      .text(`${env.appName} · rapport ${periode.libelle}`, 40, 812, { width: 400, lineBreak: false })
      .text(`Page ${i - range.start + 1}/${range.count}`, 455, 812, { width: 100, align: 'right', lineBreak: false });
  }
  doc.end();
}

module.exports = { rendre };
