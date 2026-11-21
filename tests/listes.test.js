const { createApp, db, resetDb, createUser, login } = require('./helpers');
const { importerCatalogue } = require('../src/services/catalogueImport.service');
const { lirePage } = require('../src/utils/pagination');

let awa;
let moussa;
let admin;

beforeAll(async () => {
  const { siteId } = await resetDb();
  await importerCatalogue();
  const app = createApp();
  const c1 = await db.Caisse.findOne({ where: { code: 'C1' } });
  const c2 = await db.Caisse.create({ siteId, code: 'C2', libelle: 'Caisse 2' });
  const u1 = await createUser({ siteId, email: 'awa@test.sn', prenom: 'Awa' });
  const u2 = await createUser({ siteId, email: 'moussa@test.sn', prenom: 'Moussa' });
  await c1.addCaissier(u1);
  await c2.addCaissier(u2);
  awa = await login(app, 'awa@test.sn', 'Secret-123');
  moussa = await login(app, 'moussa@test.sn', 'Secret-123');
  admin = await login(app, 'admin@test.sn', 'Admin-12345');
  const especes = (await db.ModePaiement.findOne({ where: { code: 'ESPECES' } })).id;
  const flyers = (await db.Variante.findOne({ where: { reference: 'FLYERS-A5' } })).id;
  await awa.post(`/caisse/ouvrir/${c1.id}`, { saisie: 'global', fond: '0' });
  // 30 commandes d'Awa à 10 000 (10 000 encaissés sur les 10 premières), 1 commande de Moussa
  for (let i = 0; i < 30; i++) {
    const r = await awa.post('/commandes', {
      clientNom: `Client ${String(i).padStart(2, '0')}`,
      'lignes[0][varianteId]': flyers,
      'lignes[0][quantite]': '1',
      'lignes[0][prixUnitaire]': '10000',
      ...(i < 10 ? { acompte: '10000', modePaiementId: especes } : {}),
    });
    expect(r.status).toBe(302);
  }
  await moussa.post('/commandes', {
    clientNom: 'Chez Moussa',
    'lignes[0][varianteId]': flyers,
    'lignes[0][quantite]': '1',
    'lignes[0][prixUnitaire]': '99000',
  });
}, 60000);

describe('Pagination', () => {
  test('lecture du numéro de page', () => {
    expect(lirePage({})).toEqual({ page: 1, limit: 25, offset: 0 });
    expect(lirePage({ page: '3' })).toEqual({ page: 3, limit: 25, offset: 50 });
    expect(lirePage({ page: '-4' }).page).toBe(1);
    expect(lirePage({ page: 'abc' }).page).toBe(1);
  });

  // Chaque commande a deux liens (carte mobile + ligne du tableau ordinateur) : on compte les commandes distinctes.
  const nbCommandes = (html) => new Set(html.match(/href="\/commandes\/\d+"/g) || []).size;

  test('commandes : 25 par page, filtres conservés, page hors limites ramenée à la dernière', async () => {
    const p1 = await awa.agent.get('/commandes');
    expect(p1.text).toContain('1–25');
    expect(p1.text).toContain('sur <strong class="text-ink">30</strong>');
    expect(nbCommandes(p1.text)).toBe(25);
    expect(p1.text).toContain('href="?page=2"');
    const p2 = await awa.agent.get('/commandes?page=2');
    expect(nbCommandes(p2.text)).toBe(5);
    expect(p2.text).toContain('26–30');
    const trop = await awa.agent.get('/commandes?page=99');
    expect(trop.text).toContain('26–30');
    const filtre = await awa.agent.get('/commandes?paiement=reste');
    expect(filtre.text).toContain('1–20');
  });
});

describe('Indicateurs', () => {
  test('commandes : calculés sur tout le résultat, pas sur la page, et dans la portée', async () => {
    const res = await awa.agent.get('/commandes?page=2');
    expect(res.text).toContain('300 000'); // CA des 30 commandes d'Awa
    expect(res.text).toContain('200 000'); // reste à encaisser
    expect(res.text).toContain('20 commande(s)');
    expect(res.text).not.toContain('399 000'); // la commande de Moussa n'est pas dans sa portée
    const tout = await admin.agent.get('/commandes');
    expect(tout.text).toContain('399 000');
  });

  test('autres listes : indicateurs et pages présents', async () => {
    const pages = {
      '/clients': 'Créances clients',
      '/depenses': 'Total des dépenses',
      '/documents': 'Factures émises',
      '/stock': 'Valeur du stock',
      '/catalogue': 'Prestations actives',
      '/admin/sessions': 'Caisses ouvertes',
      '/admin/utilisateurs': 'Comptes actifs',
    };
    for (const [url, libelle] of Object.entries(pages)) {
      const res = await admin.agent.get(url);
      expect(res.status).toBe(200);
      expect(res.text).toContain(libelle);
    }
    const docs = await admin.agent.get('/documents');
    expect(docs.text).toContain('10 reçu(s)');
    expect(docs.text).toContain('100 000');
    expect((await admin.agent.get('/notifications')).status).toBe(200);
    expect((await admin.agent.get('/admin/journal?page=2')).status).toBe(200);
    expect((await admin.agent.get('/stock/historique')).status).toBe(200);
    expect((await admin.agent.get('/stock/transferts')).status).toBe(200);
  });
});
