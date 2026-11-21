const { createApp, db, resetDb, createUser, login, ADMIN, ROLES } = require('./helpers');
const { importerCatalogue } = require('../src/services/catalogueImport.service');

let app;
let siteId;
let awa;
let moussa;
let caisse;

const ref = async (reference) => (await db.Variante.findOne({ where: { reference } })).id;

beforeAll(async () => {
  ({ siteId } = await resetDb());
  await importerCatalogue();
  // Bâche au m² : prix renseigné et activée pour les tests
  const bache = await db.Produit.findOne({ where: { nom: 'Bâche imprimée' }, include: ['variantes'] });
  await bache.update({ actif: true });
  await bache.variantes[0].update({ prixClient: 5000, prixRevendeur: 4500 });
  app = createApp();
  caisse = await db.Caisse.findOne({ where: { code: 'C1' } });
  const u1 = await createUser({ siteId, email: 'awa@test.sn', password: 'Secret-123', prenom: 'Awa' });
  await createUser({ siteId, email: 'moussa@test.sn', password: 'Secret-123', prenom: 'Moussa' });
  await caisse.addCaissier(u1);
  awa = await login(app, 'awa@test.sn', 'Secret-123');
  moussa = await login(app, 'moussa@test.sn', 'Secret-123');
});

describe('Clients', () => {
  test('chaque caissier ne voit que ses clients ; le gérant voit tout son site', async () => {
    await awa.post('/clients', { nom: 'Boutique Keur Fatou', telephone: '77 111 22 33', type: 'REVENDEUR' });
    await moussa.post('/clients', { nom: 'Cabinet Ndiaye', type: 'PARTICULIER' });
    const listAwa = await awa.agent.get('/clients');
    expect(listAwa.text).toContain('Boutique Keur Fatou');
    expect(listAwa.text).not.toContain('Cabinet Ndiaye');
    const ndiaye = await db.Client.findOne({ where: { nom: 'Cabinet Ndiaye' } });
    expect((await awa.agent.get(`/clients/${ndiaye.id}`)).status).toBe(404);

    await createUser({ siteId, email: 'gerant@test.sn', password: 'Secret-123', role: ROLES.GERANT });
    const g = await login(app, 'gerant@test.sn', 'Secret-123');
    const listG = await g.agent.get('/clients');
    expect(listG.text).toContain('Boutique Keur Fatou');
    expect(listG.text).toContain('Cabinet Ndiaye');
  });

  test('validation : nom obligatoire, téléphone valide', async () => {
    const res = await awa.post('/clients', { nom: '', telephone: 'abc', type: 'PARTICULIER' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Nom est obligatoire');
    expect(res.text).toContain('Numéro de téléphone invalide');
  });
});

describe('Commandes', () => {
  let commandeId;

  test('création au tarif revendeur : m², option, ligne libre, prix modifié', async () => {
    // Awa ouvre sa caisse : la commande y sera rattachée
    await awa.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '0' });
    const client = await db.Client.findOne({ where: { nom: 'Boutique Keur Fatou' } });
    const flyers = await ref('FLYERS-A5');
    const option = await db.OptionProduit.findOne({ where: { libelle: 'Couleur' } });
    const sacNoirGm = await ref('SAC-NOIR-GM');
    const res = await awa.post('/commandes', {
      clientId: client.id,
      dateLivraison: '2026-11-22',
      lignes: {
        0: { varianteId: await ref('BACHE-IMPRIMEE'), quantite: '2', largeur: '3', hauteur: '2', uniteMesure: 'm' },
        1: { varianteId: flyers, quantite: '1', prixUnitaire: '7 000' },
        2: { varianteId: sacNoirGm, quantite: '2', options: [String(option.id)] },
        3: {
          varianteId: 'libre',
          designation: 'Maquette logo',
          modeTarif: 'UNITE',
          quantite: '1',
          prixUnitaire: '10000',
        },
        4: {},
      },
    });
    expect(res.status).toBe(302);
    const c = await db.Commande.findOne({ where: { clientId: client.id }, include: ['lignes'] });
    commandeId = c.id;
    const l = c.lignes.sort((a, b) => a.ordre - b.ordre);
    // Bâche : 6 m² × 2 × 4 500 (revendeur) = 54 000
    expect([l[0].surface, l[0].prixBase, l[0].total]).toEqual([6, 4500, 54000]);
    // Flyers : prix revendeur 8 000 ramené à 7 000
    expect([l[1].prixBase, l[1].prixUnitaire, l[1].total]).toEqual([8000, 7000, 7000]);
    // Sac noir GM revendeur 35 000 + couleur 2 000, × 2 lots
    expect([l[2].total, l[2].montantOptions]).toEqual([74000, 4000]);
    expect(l[2].options).toEqual([expect.objectContaining({ libelle: 'Couleur', supplement: 2000 })]);
    expect([l[3].varianteId, l[3].designation, l[3].total]).toEqual([null, 'Maquette logo', 10000]);
    expect(c.total).toBe(54000 + 7000 + 74000 + 10000);
    expect(c.totalBase - c.total).toBe(1000);
    expect(c.numero).toBe(`CMD-SP-${new Date().getFullYear()}-00001`);
    expect(c.caisseId).toBe(caisse.id);
    expect(c.typeClient).toBe('REVENDEUR');
    expect(c.clientTelephone).toBe('771112233');
  });

  test('client de passage au tarif client, numéro suivant, sans caisse', async () => {
    await moussa.post('/commandes', {
      clientNom: 'Mme Sow',
      typeClient: 'PARTICULIER',
      lignes: { 0: { varianteId: await ref('MUG'), quantite: '3' } },
    });
    const c = await db.Commande.findOne({ where: { clientNom: 'Mme Sow' } });
    expect(c.total).toBe(4500);
    expect(c.numero).toBe(`CMD-SP-${new Date().getFullYear()}-00002`);
    expect(c.caisseId).toBeNull();
    expect(c.clientId).toBeNull();
  });

  test('erreurs : ligne libre sans prix, m² sans dimensions, aucune ligne', async () => {
    const empty = await awa.post('/commandes', { clientNom: 'X', lignes: { 0: {} } });
    expect(empty.status).toBe(422);
    expect(empty.text).toContain('Ajoutez au moins une ligne');
    const bad = await awa.post('/commandes', {
      lignes: {
        0: { varianteId: 'libre', designation: 'Sans prix', quantite: '1' },
        1: { varianteId: await ref('BACHE-IMPRIMEE'), quantite: '1' },
      },
    });
    expect(bad.status).toBe(422);
    expect(bad.text).toContain('Prix invalide');
    expect(bad.text).toContain('Dimensions invalides');
    expect(await db.Commande.count()).toBe(2);
  });

  test('un caissier ne voit pas les commandes d’un autre caissier', async () => {
    expect((await moussa.agent.get(`/commandes/${commandeId}`)).status).toBe(404);
    const list = await moussa.agent.get('/commandes');
    expect(list.text).toContain('Mme Sow');
    expect(list.text).not.toContain('Boutique Keur Fatou');
  });

  test('l’admin filtre par caisse', async () => {
    const admin = await login(app, ADMIN.email, ADMIN.password);
    const res = await admin.agent.get(`/commandes?caisseId=${caisse.id}`);
    expect(res.text).toContain('Boutique Keur Fatou');
    expect(res.text).not.toContain('Mme Sow');
  });

  test('modification tant que la commande est en cours, puis prête → livrée (lignes figées)', async () => {
    const edit = await awa.agent.get(`/commandes/${commandeId}/modifier`);
    expect(edit.status).toBe(200);
    expect(edit.text).toContain('Maquette logo');
    await awa.post(`/commandes/${commandeId}`, {
      clientId: (await db.Client.findOne({ where: { nom: 'Boutique Keur Fatou' } })).id,
      lignes: {
        0: {
          varianteId: 'libre',
          designation: 'Maquette logo',
          modeTarif: 'UNITE',
          quantite: '1',
          prixUnitaire: '12000',
        },
      },
    });
    let c = await db.Commande.findByPk(commandeId);
    expect(c.total).toBe(12000);

    await awa.post(`/commandes/${commandeId}/statut`, { statut: 'PRETE' });
    await awa.post(`/commandes/${commandeId}/statut`, { statut: 'LIVREE' });
    c = await c.reload();
    expect(c.statut).toBe('LIVREE');
    // Plus de modification ni de retour en arrière
    await awa.post(`/commandes/${commandeId}`, {
      lignes: { 0: { varianteId: 'libre', designation: 'X', quantite: '1', prixUnitaire: '1' } },
    });
    await awa.post(`/commandes/${commandeId}/statut`, { statut: 'EN_COURS' });
    c = await c.reload();
    expect([c.statut, c.total]).toEqual(['LIVREE', 12000]);
    const evts = await db.CommandeEvenement.findAll({ where: { commandeId }, order: [['id', 'ASC']] });
    expect(evts.map((e) => e.vers || e.type)).toEqual(['EN_COURS', 'MODIFICATION', 'PRETE', 'LIVREE']);
  });

  test('annulation : motif obligatoire', async () => {
    const c = await db.Commande.findOne({ where: { clientNom: 'Mme Sow' } });
    await moussa.post(`/commandes/${c.id}/statut`, { statut: 'ANNULEE' });
    expect((await c.reload()).statut).toBe('EN_COURS');
    await moussa.post(`/commandes/${c.id}/statut`, { statut: 'ANNULEE', motif: 'Client injoignable' });
    expect((await c.reload()).statut).toBe('ANNULEE');
  });

  test('le formulaire affiche les deux tarifs et les options du catalogue', async () => {
    const page = await awa.agent.get('/commandes/nouvelle');
    expect(page.status).toBe(200);
    expect(page.text).toContain('data-prix-r="35000"');
    expect(page.text).toContain('Ligne libre');
    expect(page.text).toContain('&#34;Couleur&#34;');
  });
});
