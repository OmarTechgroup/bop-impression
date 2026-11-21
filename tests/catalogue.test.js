const { createApp, db, resetDb, createUser, login, ADMIN } = require('./helpers');
const { calculerLigne, prixDeBase, supplementOption } = require('../src/services/pricing.service');
const { importerCatalogue } = require('../src/services/catalogueImport.service');
const { slugReference } = require('../src/services/catalogue.service');

describe('Moteur de prix', () => {
  test('prix revendeur, ou prix client si vide', () => {
    expect(prixDeBase({ prixClient: 45000, prixRevendeur: 35000 }, 'REVENDEUR')).toBe(35000);
    expect(prixDeBase({ prixClient: 45000, prixRevendeur: 35000 }, 'PARTICULIER')).toBe(45000);
    expect(prixDeBase({ prixClient: 1500, prixRevendeur: null }, 'REVENDEUR')).toBe(1500);
    expect(supplementOption({ supplementClient: 2000, supplementRevendeur: null }, 'REVENDEUR')).toBe(2000);
  });

  test('au lot avec option : 3 lots × (35 000 + 2 000)', () => {
    expect(calculerLigne({ modeTarif: 'LOT', prixUnitaire: 35000, quantite: 3, supplements: [2000] })).toEqual({
      surface: null,
      montantBase: 105000,
      montantOptions: 6000,
      total: 111000,
    });
  });

  test('au m² en mètres (défaut) : 3 × 2 m, 2 exemplaires, 5 000 /m²', () => {
    const r = calculerLigne({ modeTarif: 'M2', prixUnitaire: 5000, quantite: 2, largeur: 3, hauteur: 2 });
    expect(r.surface).toBe(6);
    expect(r.total).toBe(60000);
  });

  test('au m² en centimètres, décimales et virgule', () => {
    const r = calculerLigne({
      modeTarif: 'M2',
      prixUnitaire: 4500,
      quantite: 1,
      largeur: '150',
      hauteur: '80',
      uniteMesure: 'cm',
    });
    expect(r.surface).toBe(1.2);
    expect(r.total).toBe(5400);
    const v = calculerLigne({ modeTarif: 'M2', prixUnitaire: '3 000', quantite: 1, largeur: '1,25', hauteur: '0,9' });
    expect(v.total).toBe(3375);
  });

  test('saisies invalides refusées', () => {
    expect(() => calculerLigne({ modeTarif: 'UNITE', prixUnitaire: 100, quantite: 0 })).toThrow(RangeError);
    expect(() => calculerLigne({ modeTarif: 'M2', prixUnitaire: 100, quantite: 1, largeur: 0, hauteur: 1 })).toThrow(
      RangeError,
    );
    expect(() => calculerLigne({ modeTarif: 'UNITE', prixUnitaire: -1, quantite: 1 })).toThrow(RangeError);
  });

  test('références lisibles', () => {
    expect(slugReference('Sac noir importé', 'GM')).toBe('SAC-NOIR-IMPORTE-GM');
    expect(slugReference('Sac biodégradable', 'GM+ (60/50)')).toBe('SAC-BIODEGRADABLE-GM-60-50');
  });
});

describe('Catalogue', () => {
  let admin;
  let app;
  beforeAll(async () => {
    const { siteId } = await resetDb();
    app = createApp();
    admin = await login(app, ADMIN.email, ADMIN.password);
    await createUser({ siteId, email: 'caissier@test.sn', password: 'Secret-123' });
  });

  test('import de la grille de prix BOP, idempotent', async () => {
    const first = await importerCatalogue();
    expect(first.categories).toBe(5);
    expect(first.variantes).toBeGreaterThanOrEqual(45);
    const second = await importerCatalogue();
    expect(second).toEqual({ categories: 0, produits: 0, variantes: 0, options: 0 });
    const gm = await db.Variante.findOne({ where: { reference: 'SAC-NOIR-GM' } });
    expect([gm.prixClient, gm.prixRevendeur]).toEqual([45000, 35000]);
    const bache = await db.Produit.findOne({ where: { nom: 'Bâche imprimée' } });
    expect(bache.actif).toBe(false);
    expect(bache.modeTarif).toBe('M2');
  });

  test('un caissier consulte et cherche, sans pouvoir modifier', async () => {
    const caissier = await login(app, 'caissier@test.sn', 'Secret-123');
    const page = await caissier.agent.get('/catalogue?q=flyers');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Flyers');
    expect(page.text).not.toContain('Sac noir importé');
    expect(page.text).not.toContain('Nouvelle prestation');
    expect((await caissier.agent.get('/catalogue/prestations/nouvelle')).status).toBe(403);
  });

  test('créer une prestation au m² avec variantes et option', async () => {
    const cat = await db.Categorie.findOne({ where: { nom: 'Grand format' } });
    const res = await admin.post('/catalogue/prestations', {
      nom: 'Vinyle adhésif',
      categorieId: cat.id,
      modeTarif: 'M2',
      actif: ['off', 'on'],
      variantes: {
        0: { libelle: 'Brillant', prixClient: '6 000', prixRevendeur: '5 000' },
        1: { libelle: 'Mat', prixClient: '6500' },
      },
      options: { 0: { libelle: 'Découpe à la forme', supplementClient: '1 000' } },
    });
    expect(res.status).toBe(302);
    const p = await db.Produit.findOne({ where: { nom: 'Vinyle adhésif' }, include: ['variantes', 'options'] });
    expect(p.unite).toBe('m²');
    expect(p.actif).toBe(true);
    expect(p.variantes.map((v) => [v.reference, v.prixClient, v.prixRevendeur])).toEqual([
      ['VINYLE-ADHESIF-BRILLANT', 6000, 5000],
      ['VINYLE-ADHESIF-MAT', 6500, null],
    ]);
    expect(p.options[0].supplementClient).toBe(1000);
  });

  test('modifier un prix et retirer une variante (jamais supprimée), tracé au journal', async () => {
    const p = await db.Produit.findOne({ where: { nom: 'Vinyle adhésif' }, include: ['variantes'] });
    const [brillant, mat] = p.variantes.sort((a, b) => a.ordre - b.ordre);
    await admin.post(`/catalogue/prestations/${p.id}`, {
      nom: p.nom,
      categorieId: p.categorieId,
      modeTarif: 'M2',
      actif: ['off', 'on'],
      variantes: {
        0: { id: brillant.id, libelle: 'Brillant', prixClient: '7000', reference: brillant.reference },
        1: { id: mat.id, libelle: 'Mat', prixClient: '6500', retirer: 'on', reference: mat.reference },
      },
    });
    await brillant.reload();
    await mat.reload();
    expect(brillant.prixClient).toBe(7000);
    expect(mat.actif).toBe(false);
    expect(await db.Variante.count({ where: { produitId: p.id } })).toBe(2);
    const log = await db.AuditLog.findOne({ where: { action: 'catalogue.updated', entiteId: p.id } });
    expect(log.avant.variantes[0].prixClient).toBe(6000);
  });

  test('refus : aucune variante active, prix invalide', async () => {
    const cat = await db.Categorie.findOne();
    const none = await admin.post('/catalogue/prestations', {
      nom: 'Vide',
      categorieId: cat.id,
      modeTarif: 'UNITE',
      variantes: {},
    });
    expect(none.status).toBe(422);
    expect(none.text).toContain('Au moins une variante active');
    const bad = await admin.post('/catalogue/prestations', {
      nom: 'Mauvais prix',
      categorieId: cat.id,
      modeTarif: 'UNITE',
      variantes: { 0: { libelle: 'X', prixClient: 'abc' } },
    });
    expect(bad.status).toBe(422);
    expect(bad.text).toContain('Prix client invalide');
  });

  test('API : prix selon le type de client, variantes désactivées exclues', async () => {
    const part = await admin.agent.get('/catalogue/api/variantes?q=sac%20noir');
    const rev = await admin.agent.get('/catalogue/api/variantes?q=sac%20noir&typeClient=REVENDEUR');
    const gm = (r) => r.body.items.find((i) => i.reference === 'SAC-NOIR-GM');
    expect(gm(part).prix).toBe(45000);
    expect(gm(rev).prix).toBe(35000);
    expect(gm(rev).options).toEqual([expect.objectContaining({ libelle: 'Couleur', supplement: 2000 })]);
    const vinyle = await admin.agent.get('/catalogue/api/variantes?q=vinyle');
    expect(vinyle.body.items.map((i) => i.reference)).toEqual(['VINYLE-ADHESIF-BRILLANT']);
  });

  test('catégories : création et nom unique', async () => {
    await admin.post('/catalogue/categories', { nom: 'Signalétique', ordre: '9' });
    await admin.post('/catalogue/categories', { nom: 'Signalétique', ordre: '10' });
    expect(await db.Categorie.count({ where: { nom: 'Signalétique' } })).toBe(1);
  });
});
