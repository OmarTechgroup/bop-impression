const { createApp, db, resetDb, createUser, login, ADMIN, ROLES } = require('./helpers');
const { importerCatalogue } = require('../src/services/catalogueImport.service');
const stock = require('../src/services/stock.service');

let app;
let admin;
let depotA;
let depotB;
let tshirt;
let mug;

const qte = async (varianteId, depotId) => {
  const n = await db.StockNiveau.findOne({ where: { varianteId, depotId } });
  return n ? n.quantite : 0;
};

beforeAll(async () => {
  const { siteId } = await resetDb();
  await importerCatalogue();
  app = createApp();
  admin = await login(app, ADMIN.email, ADMIN.password);
  depotA = await db.Depot.findOne({ where: { siteId, estPrincipal: true } });
  const site2 = await db.Site.create({ code: 'S2', nom: 'Site 2' });
  depotB = await db.Depot.create({ siteId: site2.id, code: 'DP', nom: 'Dépôt site 2', estPrincipal: true });
  tshirt = await db.Variante.findOne({ where: { reference: 'T-SHIRT-SUPPORT' } });
  mug = await db.Variante.findOne({ where: { reference: 'MUG' } });
  await createUser({ siteId: site2.id, email: 'gerant2@test.sn', password: 'Secret-123', role: ROLES.GERANT });
  await createUser({ siteId, email: 'caissier@test.sn', password: 'Secret-123' });
});

describe('Stock', () => {
  test('seuls les articles « stockés » apparaissent', async () => {
    const lignes = await stock.tableau(depotA.id);
    const refs = lignes.map((l) => l.variante.reference);
    expect(refs).toEqual(expect.arrayContaining(['T-SHIRT-SUPPORT', 'MUG', 'CLE-USB', 'CASQUETTE']));
    expect(refs).not.toContain('FLYERS-A5');
  });

  test('entrée multi-lignes avec BL et coût', async () => {
    const res = await admin.post('/stock/entree', {
      depotId: depotA.id,
      reference: 'BL-001',
      lignes: {
        0: { varianteId: tshirt.id, quantite: '100', coutUnitaire: '900' },
        1: { varianteId: mug.id, quantite: '40' },
        2: {},
      },
    });
    expect(res.headers.location).toBe(`/stock?depotId=${depotA.id}`);
    expect(await qte(tshirt.id, depotA.id)).toBe(100);
    expect(await qte(mug.id, depotA.id)).toBe(40);
    const m = await db.MouvementStock.findOne({ where: { varianteId: tshirt.id, type: 'ENTREE' } });
    expect([m.quantite, m.stockApres, m.coutUnitaire, m.reference]).toEqual([100, 100, 900, 'BL-001']);
  });

  test('sortie : motif obligatoire, jamais en dessous de zéro', async () => {
    await admin.post('/stock/sortie', { depotId: depotA.id, lignes: { 0: { varianteId: mug.id, quantite: '5' } } });
    expect(await qte(mug.id, depotA.id)).toBe(40);
    await admin.post('/stock/sortie', {
      depotId: depotA.id,
      motif: 'Casse',
      lignes: { 0: { varianteId: mug.id, quantite: '41' } },
    });
    expect(await qte(mug.id, depotA.id)).toBe(40);
    await admin.post('/stock/sortie', {
      depotId: depotA.id,
      motif: 'Casse',
      lignes: { 0: { varianteId: mug.id, quantite: '3' } },
    });
    expect(await qte(mug.id, depotA.id)).toBe(37);
  });

  test('un article non stocké est refusé', async () => {
    const flyer = await db.Variante.findOne({ where: { reference: 'FLYERS-A5' } });
    await expect(
      stock.entreeOuSortie(await db.User.findOne({ where: { email: ADMIN.email } }), 1, {
        depotId: depotA.id,
        lignes: [{ varianteId: flyer.id, quantite: 1 }],
      }),
    ).rejects.toThrow("n'est pas suivi en stock");
  });

  test('transfert inter-sites : envoi, réception par le gérant destinataire', async () => {
    await admin.post('/stock/transferts', {
      depotSourceId: depotA.id,
      depotDestId: depotB.id,
      lignes: { 0: { varianteId: tshirt.id, quantite: '30' } },
    });
    const t = await db.Transfert.findOne({ order: [['id', 'DESC']] });
    expect(t.statut).toBe('EN_COURS');
    expect(await qte(tshirt.id, depotA.id)).toBe(70);
    expect(await qte(tshirt.id, depotB.id)).toBe(0);

    const gerant = await login(app, 'gerant2@test.sn', 'Secret-123');
    const page = await gerant.agent.get('/stock');
    expect(page.text).toContain('à réceptionner');
    await gerant.post(`/stock/transferts/${t.id}/recevoir`);
    await t.reload();
    expect(t.statut).toBe('RECU');
    expect(await qte(tshirt.id, depotB.id)).toBe(30);
    // Déjà reçu : rien ne bouge
    await gerant.post(`/stock/transferts/${t.id}/recevoir`);
    expect(await qte(tshirt.id, depotB.id)).toBe(30);
  });

  test('annulation d’un transfert : le stock revient à la source', async () => {
    await admin.post('/stock/transferts', {
      depotSourceId: depotA.id,
      depotDestId: depotB.id,
      lignes: { 0: { varianteId: mug.id, quantite: '7' } },
    });
    const t = await db.Transfert.findOne({ order: [['id', 'DESC']] });
    expect(await qte(mug.id, depotA.id)).toBe(30);
    await admin.post(`/stock/transferts/${t.id}/annuler`);
    expect(await qte(mug.id, depotA.id)).toBe(37);
    expect((await t.reload()).statut).toBe('ANNULE');
  });

  test('le gérant d’un autre site ne peut pas sortir du stock du dépôt A', async () => {
    const gerant = await login(app, 'gerant2@test.sn', 'Secret-123');
    const res = await gerant.post('/stock/sortie', {
      depotId: depotA.id,
      motif: 'x',
      lignes: { 0: { varianteId: tshirt.id, quantite: '1' } },
    });
    expect(res.status).toBe(404);
    expect(await qte(tshirt.id, depotA.id)).toBe(70);
  });

  test('inventaire : ajustements tracés, ligne vide ignorée', async () => {
    await admin.post('/stock/inventaire', {
      depotId: depotA.id,
      comptes: { [`v${tshirt.id}`]: '68', [`v${mug.id}`]: '' },
    });
    const inv = await db.Inventaire.findOne({ order: [['id', 'DESC']] });
    expect(inv.nbEcarts).toBe(1);
    expect(inv.lignes).toEqual([
      expect.objectContaining({ varianteId: tshirt.id, theorique: 70, compte: 68, ecart: -2 }),
    ]);
    expect(await qte(tshirt.id, depotA.id)).toBe(68);
    expect(await qte(mug.id, depotA.id)).toBe(37);
    expect((await admin.agent.get(`/stock/inventaires/${inv.id}`)).text).toContain('-2');
  });

  test('seuil d’alerte et carte de l’accueil', async () => {
    await admin.post('/stock/seuils', { depotId: depotA.id, varianteId: mug.id, seuil: '40' });
    const user = await db.User.findOne({ where: { email: ADMIN.email } });
    const a = await stock.alertes(user);
    expect(a).toEqual([expect.objectContaining({ libelle: 'Mug', quantite: 37, seuil: 40 })]);
    const home = await admin.agent.get('/');
    expect(home.text).toContain('Stock faible');
    const filtre = await admin.agent.get(`/stock?depotId=${depotA.id}&alertes=1`);
    expect(filtre.text).toContain('Mug');
    expect(filtre.text).not.toContain('Casquette');
  });

  test('consommation à la vente : article stocké + nomenclature, en transaction', async () => {
    const kit = await db.Variante.findOne({ where: { reference: 'TOTE-BAG' } });
    await admin.post('/stock/nomenclature', { varianteId: kit.id, composantId: mug.id, quantite: '2' });
    const user = await db.User.findOne({ where: { email: ADMIN.email } });
    await db.sequelize.transaction((t) =>
      stock.consommer(t, {
        varianteId: kit.id,
        quantite: 3,
        depotId: depotA.id,
        userId: user.id,
        reference: 'CMD-TEST',
      }),
    );
    expect(await qte(mug.id, depotA.id)).toBe(31);
    await db.sequelize.transaction((t) =>
      stock.consommer(t, {
        varianteId: tshirt.id,
        quantite: 8,
        depotId: depotA.id,
        userId: user.id,
        reference: 'CMD-TEST',
      }),
    );
    expect(await qte(tshirt.id, depotA.id)).toBe(60);
    // Vente impossible au-delà du stock : rien n'est écrit
    await expect(
      db.sequelize.transaction((t) =>
        stock.consommer(t, { varianteId: kit.id, quantite: 100, depotId: depotA.id, userId: user.id }),
      ),
    ).rejects.toThrow('Stock insuffisant');
    expect(await qte(mug.id, depotA.id)).toBe(31);
  });

  test('historique filtrable ; mouvement immuable ; caissier en lecture seule', async () => {
    const h = await admin.agent.get(`/stock/historique?depotId=${depotA.id}&type=INVENTAIRE`);
    expect(h.text).toContain('Ajustement inventaire');
    expect(h.text).not.toContain('BL-001');
    const m = await db.MouvementStock.findOne();
    await expect(m.destroy()).rejects.toThrow('ne peut pas être supprimé');

    const caissier = await login(app, 'caissier@test.sn', 'Secret-123');
    // L'employé d'une machine ne consulte pas le stock (sprint 14)
    expect((await caissier.agent.get('/stock')).status).toBe(403);
    expect((await caissier.agent.get('/stock/entree')).status).toBe(403);
  });
});
