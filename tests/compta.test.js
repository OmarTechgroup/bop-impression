const { createApp, db, resetDb, createUser, login, ROLES, csrfFrom } = require('./helpers');
const { importerCatalogue } = require('../src/services/catalogueImport.service');
const compta = require('../src/services/compta.service');

let app;
let siteId;
let awa;
let admin;
let gerant;
let especes;
let wave;
let caisse;
const today = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  ({ siteId } = await resetDb());
  await importerCatalogue();
  app = createApp();
  caisse = await db.Caisse.findOne({ where: { code: 'C1' } });
  const u1 = await createUser({ siteId, email: 'awa@test.sn', prenom: 'Awa' });
  await createUser({ siteId, email: 'gerant@test.sn', role: ROLES.GERANT });
  await caisse.addCaissier(u1);
  awa = await login(app, 'awa@test.sn', 'Secret-123');
  admin = await login(app, 'admin@test.sn', 'Admin-12345');
  gerant = await login(app, 'gerant@test.sn', 'Secret-123');
  especes = (await db.ModePaiement.findOne({ where: { code: 'ESPECES' } })).id;
  wave = (await db.ModePaiement.findOne({ where: { code: 'WAVE' } })).id;
  const flyers = (await db.Variante.findOne({ where: { reference: 'FLYERS-A5' } })).id;

  await awa.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '0' });
  // Vente 60 000 : acompte 20 000 espèces + 40 000 Wave
  const r = await awa.post('/commandes', {
    clientNom: 'Client',
    'lignes[0][varianteId]': flyers,
    'lignes[0][quantite]': '1',
    'lignes[0][prixUnitaire]': '60000',
    acompte: '20000',
    modePaiementId: especes,
  });
  await awa.post(`${r.headers.location}/paiements`, { montant: '40000', modePaiementId: wave });
  // Vente comptant sans commande (encaissement direct en caisse) : 3 000
  await awa.post('/caisse/mouvements', { type: 'ENCAISSEMENT', montant: '3000', modePaiementId: especes });
  // Dépense « Transport » 2 000 en espèces depuis la caisse (catégorie Divers 658)
  await awa.post('/caisse/mouvements', { type: 'DEPENSE', montant: '2000', modePaiementId: especes, motif: 'Taxi' });
  // Dépense hors caisse : loyer 50 000 par Wave
  const loyer = await db.CategorieDepense.findOne({ where: { code: 'LOYER' } });
  const page = await awa.agent.get('/depenses/nouvelle');
  await awa.agent
    .post('/depenses')
    .field('_csrf', csrfFrom(page.text))
    .field('source', 'HORS_CAISSE')
    .field('categorieId', String(loyer.id))
    .field('libelle', 'Loyer')
    .field('montant', '50000')
    .field('modePaiementId', String(wave));
  // Clôture avec un manquant de 1 000 (espèces théoriques 20 000 + 3 000 − 2 000 = 21 000)
  await awa.post('/caisse/cloture', {
    saisie: 'global',
    reel: '20000',
    fondLaisse: '0',
    justification: 'Erreur de rendu',
  });
});

describe('Écritures générées', () => {
  let ecritures;

  beforeAll(async () => {
    ecritures = await compta.journal(null, today, today);
  });

  test('chaque écriture est équilibrée et la balance aussi', () => {
    for (const e of ecritures) {
      const d = e.lignes.reduce((s, l) => s + l.debit, 0);
      const c = e.lignes.reduce((s, l) => s + l.credit, 0);
      expect(d).toBe(c);
    }
    const bal = compta.balance(ecritures);
    expect(bal.totalDebit).toBe(bal.totalCredit);
  });

  test('comptes attendus', () => {
    const bal = compta.balance(ecritures);
    const solde = (c) => (bal.comptes.find((x) => x.compte === c) || { solde: 0 }).solde;
    expect(solde('411')).toBe(0); // vente entièrement encaissée
    expect(solde('706')).toBe(-63000); // 60 000 + vente comptant 3 000
    expect(solde('571')).toBe(20000 + 3000 - 2000 - 1000);
    expect(solde('5212')).toBe(40000 - 50000);
    expect(solde('622')).toBe(50000);
    expect(solde('658')).toBe(2000 + 1000); // dépense Divers + manquant de caisse
  });

  test('compte de résultat et trésorerie', async () => {
    const r = compta.resultat(compta.balance(ecritures));
    expect(r.totalProduits).toBe(63000);
    expect(r.totalCharges).toBe(53000);
    expect(r.resultat).toBe(10000);
    const t = await compta.tresorerie(null, today, today);
    expect(t.ouverture).toBe(0);
    expect(t.cloture).toBe(20000 - 10000);
  });

  test('TVA ventilée si activée sur le site', async () => {
    await (await db.Site.findByPk(siteId)).update({ tvaActive: true, tvaTaux: 18 });
    const e = await compta.journal(null, today, today);
    const vente = e.find((x) => x.journal === 'VT');
    expect(vente.lignes.find((l) => l.compte === '4431').credit).toBe(60000 - Math.round(60000 / 1.18));
    await (await db.Site.findByPk(siteId)).update({ tvaActive: false });
  });

  test('CSV lisible par Excel', () => {
    const csv = compta.journalCsv(ecritures);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('Date;Journal;Pièce;Compte');
    expect(csv).toContain(';706;Prestations de services;');
  });
});

describe('Pages et droits', () => {
  test('admin : toutes les vues et exports', async () => {
    for (const vue of ['resultat', 'tresorerie', 'balance', 'journal']) {
      const r = await admin.agent.get(`/comptabilite?vue=${vue}`);
      expect(r.status).toBe(200);
    }
    expect((await admin.agent.get('/comptabilite?vue=balance')).text).toContain('équilibrée');
    const j = await admin.agent.get('/comptabilite/journal.csv');
    expect(j.status).toBe(200);
    expect(j.headers['content-type']).toContain('text/csv');
    expect((await admin.agent.get('/comptabilite/balance.csv')).status).toBe(200);
    const pdf = await admin.agent.get('/comptabilite/resultat.pdf');
    expect(pdf.headers['content-type']).toBe('application/pdf');
  });

  test('gérant : accès à son site ; caissier : refusé', async () => {
    expect((await gerant.agent.get('/comptabilite')).status).toBe(200);
    expect((await awa.agent.get('/comptabilite')).status).toBe(403);
    expect((await awa.agent.get('/comptabilite/journal.csv')).status).toBe(403);
  });
});

describe('Bilans (semaine, mois, année)', () => {
  const bilans = require('../src/services/bilan.service');

  test('périodes : semaine du lundi au dimanche, mois, année ; période voisine', () => {
    expect(bilans.lirePeriode({ bilan: 'semaine', date: '2026-11-21' })).toMatchObject({
      du: '2026-11-16',
      au: '2026-11-22',
      precedent: '2026-11-09',
    });
    expect(bilans.lirePeriode({ bilan: 'mois', date: '2026-02-10' })).toMatchObject({
      du: '2026-02-01',
      au: '2026-02-28',
      granularite: 'jour',
    });
    expect(bilans.lirePeriode({ bilan: 'annee', date: '2026-05-01' })).toMatchObject({
      du: '2026-01-01',
      au: '2026-12-31',
      granularite: 'mois',
    });
    expect(bilans.lirePeriode({ bilan: 'x' }).vue).toBe('mois');
    expect(bilans.colonnes(bilans.lirePeriode({ bilan: 'annee' }))).toHaveLength(12);
  });

  test('recettes, charges, bénéfice, marge ; par caisse ; hors caisse', async () => {
    for (const vue of ['semaine', 'mois', 'annee']) {
      const b = await bilans.bilan(null, { bilan: vue });
      expect(b.total).toMatchObject({
        recettes: 63000,
        salaires: 0,
        depenses: 52000,
        totalCharges: 52000,
        benefice: 11000,
        marge: 17.5,
      });
      const c1 = b.caisses.find((c) => c.code === 'C1');
      expect(c1).toMatchObject({ recettes: 63000, depenses: 2000, net: 61000, commandes: 1, ventes: 60000 });
      expect(b.horsCaisse.total).toBe(50000);
      expect(b.lignes.reduce((s, l) => s + l.recettes, 0)).toBe(63000);
    }
    const annee = await bilans.bilan(null, { bilan: 'annee' });
    const mois = annee.lignes.find((l) => l.cle === today.slice(0, 7));
    expect(mois).toMatchObject({ recettes: 63000, totalCharges: 52000, benefice: 11000 });
  });

  test('les salaires sont isolés des autres charges', async () => {
    const sal = await db.CategorieDepense.findOne({ where: { code: 'SALAIRES' } });
    const u = await db.User.findOne({ where: { email: 'admin@test.sn' } });
    const mode = await db.ModePaiement.findOne({ where: { code: 'VIREMENT' } });
    const d = await db.Depense.create({
      numero: 'DEP-TEST-1',
      siteId,
      categorieId: sal.id,
      libelle: 'Salaires',
      montant: 30000,
      dateDepense: today,
      source: 'HORS_CAISSE',
      modePaiementId: mode.id,
      userId: u.id,
    });
    const b = await bilans.bilan(null, { bilan: 'mois' });
    expect(b.total).toMatchObject({ salaires: 30000, depenses: 52000, totalCharges: 82000, benefice: -19000 });
    await d.update({ statut: 'ANNULEE' });
  });

  test('page : trois vues séparées (période, annuel, comptable) ; une seule affichée', async () => {
    for (const vue of ['semaine', 'mois', 'annee']) {
      const res = await admin.agent.get(`/comptabilite?bilan=${vue}`);
      expect(res.status).toBe(200);
      for (const t of [
        'Bénéfice net',
        'Recettes',
        'Charges',
        'Marge',
        'Salaires',
        'Dépenses + charges',
        'Recettes par caisse',
        'Charges hors caisse',
      ]) {
        expect(res.text).toContain(t);
      }
      expect(res.text).toContain('63 000');
      expect(res.text).not.toContain('Détail mensuel'); // vue 2 non affichée
      expect(res.text).not.toContain('Documents comptables'); // vue 3 non affichée
    }
    const annuel = await admin.agent.get('/comptabilite?section=annuel');
    for (const t of ['Bilan annuel', 'Évolution annuelle', 'Détail mensuel', 'Meilleur mois'])
      expect(annuel.text).toContain(t);
    expect(annuel.text).not.toContain('Recettes par caisse');
    const autre = await admin.agent.get('/comptabilite?section=annuel&annee=2025');
    expect(autre.text).toContain('Année 2025');
    const comptable = await admin.agent.get('/comptabilite?section=comptable&bilan=semaine');
    expect(comptable.text).toContain('Documents comptables');
    expect(comptable.text).toContain('Période des documents');
    expect(comptable.text).toContain('/comptabilite/journal.csv?periode=perso');
    expect(comptable.text).not.toContain('Recettes par caisse');
    const g = await gerant.agent.get('/comptabilite?bilan=semaine');
    expect(g.status).toBe(200);
    expect(g.text).toMatch(/Comptabilité · \S/); // nom du site du gérant
    expect((await admin.agent.get('/comptabilite?vue=journal')).text).toContain('Détail comptable');
  });
});
