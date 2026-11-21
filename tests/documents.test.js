const { createApp, db, resetDb, createUser, login, ROLES, request } = require('./helpers');
const { importerCatalogue } = require('../src/services/catalogueImport.service');
const documents = require('../src/services/document.service');
const pdf = require('../src/services/pdf.service');

let app;
let siteId;
let awa;
let moussa;
let gerant;
let caisse;
let especes;
let wave;

const tick = () => new Promise((r) => setTimeout(r, 30));

beforeAll(async () => {
  ({ siteId } = await resetDb());
  await importerCatalogue();
  app = createApp();
  caisse = await db.Caisse.findOne({ where: { code: 'C1' } });
  const u1 = await createUser({ siteId, email: 'awa@test.sn', prenom: 'Awa' });
  await createUser({ siteId, email: 'moussa@test.sn', prenom: 'Moussa' });
  await createUser({ siteId, email: 'gerant@test.sn', prenom: 'Gora', role: ROLES.GERANT });
  await caisse.addCaissier(u1);
  awa = await login(app, 'awa@test.sn', 'Secret-123');
  moussa = await login(app, 'moussa@test.sn', 'Secret-123');
  gerant = await login(app, 'gerant@test.sn', 'Secret-123');
  especes = (await db.ModePaiement.findOne({ where: { code: 'ESPECES' } })).id;
  wave = (await db.ModePaiement.findOne({ where: { code: 'WAVE' } })).id;
  await (await db.Site.findByPk(siteId)).update({ ninea: '0012345 2G3', adresse: 'Dakar, Sacré-Cœur 3' });
});

async function creerCommande(extra = {}) {
  const flyers = (await db.Variante.findOne({ where: { reference: 'FLYERS-A5' } })).id;
  const res = await awa.post('/commandes', {
    clientNom: 'Boutique Keur Fatou',
    clientTelephone: '77 111 22 33',
    'lignes[0][varianteId]': flyers,
    'lignes[0][quantite]': '2',
    'lignes[0][prixUnitaire]': '25000',
    ...extra,
  });
  expect(res.status).toBe(302);
  return Number(res.headers.location.split('/').pop());
}

describe('Devis, factures, reçus', () => {
  let id;

  test('devis manuel numéroté par site, PDF valide', async () => {
    id = await creerCommande();
    await awa.post(`/commandes/${id}/documents`, { type: 'DEVIS' });
    const devis = await db.Document.findOne({ where: { commandeId: id, type: 'DEVIS' } });
    expect(devis.numero).toMatch(/^DEV-SP-\d{4}-00001$/);
    expect(devis.montant).toBe(50000);
    expect(devis.contenu.lignes).toHaveLength(1);
    expect(devis.contenu.emetteur.ninea).toBe('0012345 2G3');
    const res = await awa.agent
      .get(`/documents/${devis.id}/pdf`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
    // Un autre caissier ne voit pas ce document
    expect((await moussa.agent.get(`/documents/${devis.id}/pdf`)).status).toBe(404);
  });

  test('le premier encaissement émet un reçu et la facture', async () => {
    await awa.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '10000' });
    await awa.post(`/commandes/${id}/paiements`, { montant: '20000', modePaiementId: wave });
    const recu = await db.Document.findOne({ where: { commandeId: id, type: 'RECU' } });
    expect(recu.numero).toMatch(/^REC-SP-\d{4}-00001$/);
    expect(recu.contenu.paiement).toMatchObject({ montant: 20000, cumul: 20000, reste: 30000, mode: 'Wave' });
    const facture = await db.Document.findOne({ where: { commandeId: id, type: 'FACTURE' } });
    expect(facture.numero).toMatch(/^FAC-SP-\d{4}-00001$/);
    expect(facture.montant).toBe(50000);
    // Deuxième paiement : nouveau reçu, même facture
    await awa.post(`/commandes/${id}/paiements`, { montant: '10000', modePaiementId: especes });
    expect(await db.Document.count({ where: { commandeId: id, type: 'FACTURE' } })).toBe(1);
    expect(await db.Document.count({ where: { commandeId: id, type: 'RECU' } })).toBe(2);
  });

  test('modifier le total réémet la facture et annule l’ancienne', async () => {
    const flyers = (await db.Variante.findOne({ where: { reference: 'FLYERS-A5' } })).id;
    await awa.post(`/commandes/${id}`, {
      clientNom: 'Boutique Keur Fatou',
      clientTelephone: '77 111 22 33',
      'lignes[0][varianteId]': flyers,
      'lignes[0][quantite]': '3',
      'lignes[0][prixUnitaire]': '25000',
    });
    const factures = await db.Document.findAll({ where: { commandeId: id, type: 'FACTURE' }, order: [['id', 'ASC']] });
    expect(factures).toHaveLength(2);
    expect(factures[0].statut).toBe('ANNULE');
    expect(factures[0].remplaceParId).toBe(factures[1].id);
    expect(factures[1].montant).toBe(75000);
    expect(factures[1].numero).toMatch(/-00002$/);
  });

  test("l'annulation d'un paiement annule son reçu", async () => {
    const p = await db.CommandePaiement.findOne({ where: { commandeId: id, montant: 10000 } });
    await awa.post(`/commandes/${id}/paiements/${p.id}/annuler`, { motif: 'Erreur' });
    const recu = await db.Document.findOne({ where: { paiementId: p.id } });
    expect(recu.statut).toBe('ANNULE');
  });

  test('lien public de partage et lien WhatsApp', async () => {
    const facture = await db.Document.findOne({ where: { commandeId: id, type: 'FACTURE', statut: 'EMIS' } });
    const pub = await request(app).get(`/d/${facture.jeton}`);
    expect(pub.status).toBe(200);
    expect(pub.headers['content-type']).toBe('application/pdf');
    expect((await request(app).get(`/d/${'0'.repeat(64)}`)).status).toBe(404);
    expect((await request(app).get('/d/abc')).status).toBe(404);
    // Lien expiré
    await facture.update({ jetonExpireLe: new Date(Date.now() - 1000) });
    expect((await request(app).get(`/d/${facture.jeton}`)).status).toBe(404);
    await facture.update({ jetonExpireLe: new Date(Date.now() + 86400000) });

    const wa = documents.lienWhatsApp(facture);
    expect(wa).toMatch(/^https:\/\/wa\.me\/221771112233\?text=/);
    expect(decodeURIComponent(wa)).toContain(facture.numero);
    expect(documents.numeroWhatsApp('+221 77 111 22 33')).toBe('221771112233');
    expect(documents.numeroWhatsApp('0033 6 12 34 56 78')).toBe('33612345678');
    expect(documents.numeroWhatsApp('')).toBeNull();

    const page = await awa.agent.get(`/commandes/${id}`);
    expect(page.text).toContain('wa.me/221771112233');
    const list = await awa.agent.get('/documents?type=FACTURE');
    expect(list.text).toContain(facture.numero);
  });

  test('la livraison émet la facture si aucune ; annuler la commande annule devis et facture', async () => {
    const id2 = await creerCommande();
    await awa.post(`/commandes/${id2}/statut`, { statut: 'LIVREE' });
    expect(await db.Document.count({ where: { commandeId: id2, type: 'FACTURE', statut: 'EMIS' } })).toBe(1);

    const id3 = await creerCommande();
    await awa.post(`/commandes/${id3}/documents`, { type: 'DEVIS' });
    await awa.post(`/commandes/${id3}/documents`, { type: 'FACTURE' });
    await awa.post(`/commandes/${id3}/statut`, { statut: 'ANNULEE', motif: 'Abandon' });
    const docs = await db.Document.findAll({ where: { commandeId: id3 } });
    expect(docs).toHaveLength(2);
    expect(docs.every((d) => d.statut === 'ANNULE')).toBe(true);
  });

  test('TVA ventilée quand elle est activée sur le site', async () => {
    expect(documents.ventilerTva(11800, { tvaActive: true, tvaTaux: '18.00' })).toEqual({
      taux: 18,
      ht: 10000,
      tva: 1800,
      ttc: 11800,
    });
    expect(documents.ventilerTva(11800, { tvaActive: false })).toBeNull();
    const doc = await db.Document.findOne({ where: { type: 'FACTURE' } });
    const buf = await pdf.enBuffer(
      {
        ...doc.get(),
        statut: 'ANNULE',
        motifAnnulation: 'test',
        contenu: { ...doc.contenu, tva: documents.ventilerTva(doc.montant, { tvaActive: true, tvaTaux: 18 }) },
      },
      { situation: { paye: 0, reste: doc.montant } },
    );
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(2000);
  });

  test('un document émis est immuable', async () => {
    const doc = await db.Document.findOne();
    await expect(doc.update({ montant: 1 })).rejects.toThrow('ne peut pas être modifié');
    await expect(doc.destroy()).rejects.toThrow('ne peut pas être supprimé');
  });
});

describe('Notifications', () => {
  test('commande prête : l’auteur est prévenu ; la cloche affiche le compteur', async () => {
    const id = await creerCommande();
    await gerant.post(`/commandes/${id}/statut`, { statut: 'PRETE' });
    await tick();
    const awaUser = await db.User.findOne({ where: { email: 'awa@test.sn' } });
    const n = await db.Notification.findOne({ where: { userId: awaUser.id, type: 'COMMANDE_PRETE' } });
    expect(n).toBeTruthy();
    expect(n.url).toBe(`/commandes/${id}`);
    const home = await awa.agent.get('/commandes');
    expect(home.text).toMatch(/Notifications \(\d+ non lues\)/);
    const open = await awa.agent.get(`/notifications/${n.id}`);
    expect(open.status).toBe(302);
    expect(open.headers.location).toBe(`/commandes/${id}`);
    expect((await n.reload()).luLe).not.toBeNull();
    // Pas d'accès aux notifications d'autrui
    expect((await moussa.agent.get(`/notifications/${n.id}`)).status).toBe(404);
  });

  test('écart de caisse hors seuil : gérant et admin prévenus', async () => {
    await awa.post('/caisse/cloture', {
      saisie: 'global',
      reel: '0',
      justification: 'Billets manquants',
      fondLaisse: '0',
    });
    await tick();
    const g = await db.User.findOne({ where: { email: 'gerant@test.sn' } });
    const admin = await db.User.findOne({ where: { role: 'ADMIN' } });
    expect(await db.Notification.count({ where: { userId: g.id, type: 'ECART_CAISSE' } })).toBe(1);
    expect(await db.Notification.count({ where: { userId: admin.id, type: 'ECART_CAISSE' } })).toBe(1);
    const page = await gerant.agent.get('/notifications');
    expect(page.text).toContain('Écart de caisse');
    await gerant.post('/notifications/lues');
    expect(await db.Notification.count({ where: { userId: g.id, luLe: null } })).toBe(0);
  });

  test('passage sous le seuil de stock : alerte une seule fois', async () => {
    const tshirt = await db.Variante.findOne({
      include: [{ model: db.Produit, as: 'produit', where: { suiviStock: true } }],
    });
    const depot = await db.Depot.findOne({ where: { siteId, estPrincipal: true } });
    await db.StockNiveau.create({ varianteId: tshirt.id, depotId: depot.id, quantite: 6, seuilAlerte: 5 });
    const stock = require('../src/services/stock.service');
    const admin = await db.User.findOne({ where: { role: 'ADMIN' } });
    for (const _ of [1, 2]) {
      await db.sequelize.transaction((t) =>
        stock.appliquer(t, {
          varianteId: tshirt.id,
          depotId: depot.id,
          delta: -1,
          type: 'SORTIE',
          userId: admin.id,
          motif: 'test',
        }),
      );
    }
    await tick();
    expect(await db.Notification.count({ where: { userId: admin.id, type: 'STOCK_BAS' } })).toBe(1);
  });

  test('inscription d’un appareil push (jeton validé)', async () => {
    const page = await awa.agent.get('/notifications');
    const token = page.text.match(/name="csrf-token" content="([^"]+)"/)[1];
    const ok = await awa.agent
      .post('/notifications/appareils')
      .set('X-CSRF-Token', token)
      .send({ token: 'fcm-token_abcdefghijklmnopqrstuvwxyz:123' });
    expect(ok.status).toBe(200);
    const bad = await awa.agent.post('/notifications/appareils').set('X-CSRF-Token', token).send({ token: '<script>' });
    expect(bad.status).toBe(422);
    expect(await db.Appareil.count()).toBe(1);
  });
});
