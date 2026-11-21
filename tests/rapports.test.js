const { createApp, db, resetDb, createUser, login, ROLES } = require('./helpers');
const { importerCatalogue } = require('../src/services/catalogueImport.service');
const rapports = require('../src/services/rapport.service');

let app;
let siteId;
let awa;
let moussa;
let gerant;
let admin;
let especes;
let wave;
let caisse;
let caisse2;

const today = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  ({ siteId } = await resetDb());
  await importerCatalogue();
  app = createApp();
  caisse = await db.Caisse.findOne({ where: { code: 'C1' } });
  caisse2 = await db.Caisse.create({ siteId, code: 'C2', libelle: 'Caisse 2 · Atelier', plafondEspeces: 100000 });
  const u1 = await createUser({ siteId, email: 'awa@test.sn', prenom: 'Awa', nom: 'Diop' });
  const u2 = await createUser({ siteId, email: 'moussa@test.sn', prenom: 'Moussa', nom: 'Sarr' });
  await createUser({ siteId, email: 'gerant@test.sn', prenom: 'Gora', role: ROLES.GERANT });
  await caisse.addCaissier(u1);
  await caisse2.addCaissier(u2);
  awa = await login(app, 'awa@test.sn', 'Secret-123');
  moussa = await login(app, 'moussa@test.sn', 'Secret-123');
  gerant = await login(app, 'gerant@test.sn', 'Secret-123');
  admin = await login(app, 'admin@test.sn', 'Admin-12345');
  especes = (await db.ModePaiement.findOne({ where: { code: 'ESPECES' } })).id;
  wave = (await db.ModePaiement.findOne({ where: { code: 'WAVE' } })).id;

  const flyers = (await db.Variante.findOne({ where: { reference: 'FLYERS-A5' } })).id;
  await awa.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '10000' });
  await moussa.post(`/caisse/ouvrir/${caisse2.id}`, { saisie: 'global', fond: '0' });
  // Awa : 2 commandes (50 000 dont 30 000 encaissés ; 20 000 payée en Wave), Moussa : 1 commande 40 000 payée
  const cmd = (agent, prix, extra) =>
    agent.post('/commandes', {
      clientNom: 'Client',
      'lignes[0][varianteId]': flyers,
      'lignes[0][quantite]': '1',
      'lignes[0][prixUnitaire]': String(prix),
      ...extra,
    });
  await cmd(awa, 50000, { acompte: '30000', modePaiementId: especes });
  await cmd(awa, 20000, { acompte: '20000', modePaiementId: wave });
  await cmd(moussa, 40000, { acompte: '40000', modePaiementId: especes });
  // Commande annulée : exclue du CA
  const r = await cmd(awa, 99000, {});
  await awa.post(`${r.headers.location}/statut`, { statut: 'ANNULEE', motif: 'test' });
  // Dépense depuis la caisse d'Awa
  await awa.post('/caisse/mouvements', {
    type: 'DEPENSE',
    montant: '5000',
    modePaiementId: especes,
    motif: 'Transport',
  });
});

describe('Calculs', () => {
  test('périodes : jour, semaine (lundi), mois, dates libres', () => {
    expect(rapports.lirePeriode({ periode: 'semaine', date: '2026-11-20' })).toMatchObject({
      du: '2026-11-16',
      au: '2026-11-22',
    });
    expect(rapports.lirePeriode({ periode: 'mois', date: '2026-02-10' })).toMatchObject({
      du: '2026-02-01',
      au: '2026-02-28',
    });
    const p = rapports.lirePeriode({ periode: 'perso', du: '2026-01-01', au: '2026-01-10' });
    expect(p).toMatchObject({ type: 'perso', du: '2026-01-01', au: '2026-01-10' });
    expect(p.precedent).toEqual({ du: '2025-12-22', au: '2025-12-31' });
    expect(rapports.lirePeriode({ periode: 'perso', du: 'x' }).type).toBe('jour');
  });

  test('synthèse admin : CA hors annulées, encaissé, dépenses, bénéfice', async () => {
    const u = await db.User.findOne({ where: { email: 'admin@test.sn' } });
    const s = await rapports.synthese(u, rapports.lireFiltres(u, {}), today, today);
    expect(s.ca).toBe(110000);
    expect(s.nbCommandes).toBe(3);
    expect(s.encaisseNet).toBe(90000);
    expect(s.depenses).toBe(5000);
    expect(s.benefice).toBe(105000);
    expect(s.resteARecouvrer).toBe(20000);
    expect(s.parMode.find((x) => x.cle === 'ESPECES').montant).toBe(70000);
    expect(s.parCaisse).toHaveLength(2);
    expect(s.top[0]).toMatchObject({ quantite: 3, ca: 110000, part: 100 });
  });

  test('portée : le caissier ne voit que ses opérations, même s’il force un filtre', async () => {
    const u = await db.User.findOne({ where: { email: 'awa@test.sn' } });
    const s = await rapports.synthese(u, rapports.lireFiltres(u, { userId: '999', siteId: '42' }), today, today);
    expect(s.ca).toBe(70000);
    expect(s.encaisseNet).toBe(50000);
    expect(s.parUtilisateur).toHaveLength(1);
  });

  test('filtre par caisse', async () => {
    const u = await db.User.findOne({ where: { email: 'gerant@test.sn' } });
    const s = await rapports.synthese(u, rapports.lireFiltres(u, { caisseId: String(caisse2.id) }), today, today);
    expect(s.ca).toBe(40000);
    expect(s.encaisseNet).toBe(40000);
  });

  test('série mensuelle et journalière', async () => {
    const u = await db.User.findOne({ where: { email: 'admin@test.sn' } });
    const f = rapports.lireFiltres(u, {});
    const jours = await rapports.serie(u, f, rapports._internals.ajouterJours(today, -6), today, 'jour');
    expect(jours).toHaveLength(7);
    expect(jours[6]).toMatchObject({ ventes: 110000, encaisse: 90000, depenses: 5000, benefice: 105000 });
    const mois = await rapports.serie(u, f, `${today.slice(0, 8)}01`, today, 'mois');
    expect(mois).toHaveLength(1);
  });
});

describe('Pages', () => {
  test('tableau de bord : indicateurs réels pour le gérant', async () => {
    const res = await gerant.agent.get('/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Indicateurs du jour');
    expect(res.text).toContain('110 000');
    expect(res.text).toContain('Caisses en direct');
    expect(res.text).toContain('Caisse 2 · Atelier');
    expect(res.text).toContain('Commandes à suivre');
    expect(res.text).toContain('Revenus, dépenses et bénéfice');
    for (const evol of ['30j', '12m']) expect((await gerant.agent.get(`/?evol=${evol}`)).status).toBe(200);
  });

  test("l'employé n'a pas de tableau de bord : il arrive sur sa caisse et a son rapport de la semaine", async () => {
    const res = await moussa.agent.get('/');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/caisse');
    expect((await moussa.agent.get('/rapports')).status).toBe(403);
    const semaine = await moussa.agent.get('/caisse/semaine');
    expect(semaine.status).toBe(200);
    expect(semaine.text).toContain('Rapport de la semaine');
    expect(semaine.text).toContain('40 000');
    expect(semaine.text).not.toContain('110 000');
    expect(semaine.text).toContain('Enregistrer le versement');
    expect(semaine.text).toContain('type=RETRAIT');
    const caisse = await moussa.agent.get('/caisse');
    expect(caisse.text).toContain('Ma semaine');
    expect(caisse.text).not.toContain('Tableau de bord');
  });

  test('page rapports et export PDF', async () => {
    for (const periode of ['jour', 'semaine', 'mois']) {
      const r = await admin.agent.get(`/rapports?periode=${periode}`);
      expect(r.status).toBe(200);
      expect(r.text).toContain('Encaissements par mode');
    }
    const perso = await admin.agent.get(
      `/rapports?periode=perso&du=${rapports._internals.ajouterJours(today, -40)}&au=${today}`,
    );
    expect(perso.status).toBe(200);
    const pdf = await admin.agent
      .get(`/rapports/pdf?periode=mois&caisseId=${caisse.id}&dl=1`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('attachment');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
