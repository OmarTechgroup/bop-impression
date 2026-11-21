const fs = require('fs');
const { createApp, db, resetDb, createUser, login, csrfFrom } = require('./helpers');
const { importerCatalogue } = require('../src/services/catalogueImport.service');
const { cheminJustificatif } = require('../src/services/depense.service');

let app;
let siteId;
let awa;
let moussa;
let caisse;
let caisse2;
let especes;
let wave;

const ref = async (reference) => (await db.Variante.findOne({ where: { reference } })).id;
const commande = (id) => db.Commande.findByPk(id);

beforeAll(async () => {
  ({ siteId } = await resetDb());
  await importerCatalogue();
  app = createApp();
  caisse = await db.Caisse.findOne({ where: { code: 'C1' } });
  caisse2 = await db.Caisse.create({ siteId, code: 'C2', libelle: 'Caisse 2' });
  const u1 = await createUser({ siteId, email: 'awa@test.sn', prenom: 'Awa' });
  const u2 = await createUser({ siteId, email: 'moussa@test.sn', prenom: 'Moussa' });
  await caisse.addCaissier(u1);
  await caisse2.addCaissier(u2);
  awa = await login(app, 'awa@test.sn', 'Secret-123');
  moussa = await login(app, 'moussa@test.sn', 'Secret-123');
  especes = (await db.ModePaiement.findOne({ where: { code: 'ESPECES' } })).id;
  wave = (await db.ModePaiement.findOne({ where: { code: 'WAVE' } })).id;
});

async function nouvelleCommande(agent, extra = {}) {
  const flyers = await ref('FLYERS-A5');
  const res = await agent.post('/commandes', {
    clientNom: 'Client test',
    'lignes[0][varianteId]': flyers,
    'lignes[0][quantite]': '1',
    'lignes[0][prixUnitaire]': '54000',
    ...extra,
  });
  expect(res.status).toBe(302);
  return Number(res.headers.location.split('/').pop());
}

describe('Paiements de commande', () => {
  let id;

  test('acompte refusé sans caisse ouverte, accepté une fois la caisse ouverte', async () => {
    const res = await awa.post('/commandes', {
      clientNom: 'Client test',
      'lignes[0][varianteId]': await ref('FLYERS-A5'),
      'lignes[0][quantite]': '1',
      'lignes[0][prixUnitaire]': '54000',
      acompte: '20000',
      modePaiementId: especes,
    });
    expect(res.status).toBe(422);
    expect(res.text).toContain('Ouvrez votre caisse');
    expect(await db.Commande.count()).toBe(0);

    await awa.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '5000' });
    id = await nouvelleCommande(awa, { acompte: '20000', modePaiementId: especes });
    const c = await commande(id);
    expect(c.montantPaye).toBe(20000);
    expect(c.statutPaiement()).toBe('ACOMPTE');
    const p = await db.CommandePaiement.findOne({ where: { commandeId: id }, include: ['mouvement'] });
    expect(p.nature).toBe('ACOMPTE');
    expect(p.mouvement.type).toBe('ENCAISSEMENT');
    expect(p.mouvement.reference).toBe(c.numero);
  });

  test("l'acompte ne peut pas dépasser le total", async () => {
    const res = await awa.post('/commandes', {
      clientNom: 'X',
      'lignes[0][varianteId]': await ref('FLYERS-A5'),
      'lignes[0][quantite]': '1',
      'lignes[0][prixUnitaire]': '1000',
      acompte: '5000',
      modePaiementId: especes,
    });
    expect(res.status).toBe(422);
    expect(res.text).toContain('dépasse le total');
  });

  test('solde : pas de trop-perçu, puis commande payée', async () => {
    await awa.post(`/commandes/${id}/paiements`, { montant: '40000', modePaiementId: wave });
    expect((await commande(id)).montantPaye).toBe(20000);
    await awa.post(`/commandes/${id}/paiements`, { montant: '34000', modePaiementId: wave });
    const c = await commande(id);
    expect(c.montantPaye).toBe(54000);
    expect(c.statutPaiement()).toBe('PAYEE');
    const solde = await db.CommandePaiement.findOne({ where: { commandeId: id, nature: 'SOLDE' } });
    expect(solde.montant).toBe(34000);
    const page = await awa.agent.get(`/commandes/${id}`);
    expect(page.text).toContain('Payée');
  });

  test('seule la personne qui a encaissé peut annuler, et le payé est recalculé (aussi depuis la caisse)', async () => {
    const solde = await db.CommandePaiement.findOne({ where: { commandeId: id, nature: 'SOLDE' } });
    // Moussa ne voit pas la commande d'Awa
    const r = await moussa.post(`/commandes/${id}/paiements/${solde.id}/annuler`, { motif: 'test' });
    expect(r.status).toBe(404);

    await awa.post(`/commandes/${id}/paiements/${solde.id}/annuler`, { motif: 'Erreur de mode' });
    let c = await commande(id);
    expect(c.montantPaye).toBe(20000);
    expect((await solde.reload()).annule).toBe(true);

    // Annulation de l'acompte depuis l'écran de caisse : la commande suit
    const acompte = await db.CommandePaiement.findOne({ where: { commandeId: id, nature: 'ACOMPTE' } });
    const session = await db.SessionCaisse.findOne({ where: { userOuvertId: (await c.getUser()).id } });
    await awa.post(`/caisse/mouvements/${acompte.mouvementId}/annuler`, { motif: 'Doublon' });
    c = await commande(id);
    expect(c.montantPaye).toBe(0);
    expect(c.statutPaiement()).toBe('NON_PAYEE');
    expect(session).toBeTruthy();
  });

  test('modification : le nouveau total ne peut pas être inférieur au payé', async () => {
    await awa.post(`/commandes/${id}/paiements`, { montant: '30000', modePaiementId: especes });
    const res = await awa.post(`/commandes/${id}`, {
      clientNom: 'Client test',
      'lignes[0][varianteId]': await ref('FLYERS-A5'),
      'lignes[0][quantite]': '1',
      'lignes[0][prixUnitaire]': '25000',
    });
    expect(res.status).toBe(422);
    expect(res.text).toContain('inférieur au montant déjà encaissé');
  });

  test('annulation puis remboursement plafonné au payé', async () => {
    await awa.post(`/commandes/${id}/statut`, { statut: 'ANNULEE', motif: 'Client parti' });
    let c = await commande(id);
    expect(c.statutPaiement()).toBe('A_REMBOURSER');
    expect(c.resteAPayer()).toBe(0);
    // Encaisser une commande annulée : refusé
    await awa.post(`/commandes/${id}/paiements`, { montant: '1000', modePaiementId: especes });
    expect((await commande(id)).montantPaye).toBe(30000);
    // Trop rembourser : refusé
    await awa.post(`/commandes/${id}/remboursements`, { montant: '40000', modePaiementId: especes });
    expect((await commande(id)).montantPaye).toBe(30000);
    await awa.post(`/commandes/${id}/remboursements`, { montant: '30000', modePaiementId: especes });
    c = await commande(id);
    expect(c.montantPaye).toBe(0);
    expect(c.statutPaiement()).toBe('NON_PAYEE');
    const m = await db.Mouvement.findOne({ where: { type: 'REMBOURSEMENT' } });
    expect(m.sens).toBe(-1);
    expect(m.montant).toBe(30000);
  });

  test('remboursement en espèces limité aux espèces en caisse', async () => {
    const id2 = await nouvelleCommande(awa, { acompte: '54000', modePaiementId: wave });
    await awa.post(`/commandes/${id2}/statut`, { statut: 'ANNULEE', motif: 'Annulée' });
    // fond 5000 + 0 espèces nettes : 54 000 en espèces impossible
    await awa.post(`/commandes/${id2}/remboursements`, { montant: '54000', modePaiementId: especes });
    expect((await commande(id2)).montantPaye).toBe(54000);
    await awa.post(`/commandes/${id2}/remboursements`, { montant: '54000', modePaiementId: wave });
    expect((await commande(id2)).montantPaye).toBe(0);
  });

  test('filtre « reste à payer » de la liste', async () => {
    const id3 = await nouvelleCommande(awa, { acompte: '10000', modePaiementId: wave });
    const c3 = await commande(id3);
    const list = await awa.agent.get('/commandes?paiement=reste');
    expect(list.status).toBe(200);
    expect(list.text).toContain(c3.numero);
    expect(list.text).toContain('Reste à encaisser');
  });
});

describe('Sortie de stock à la livraison', () => {
  test('les articles stockés sortent du dépôt principal, une seule fois', async () => {
    const tshirt = await db.Variante.findOne({
      include: [{ model: db.Produit, as: 'produit', where: { suiviStock: true } }],
    });
    const depot = await db.Depot.findOne({ where: { siteId, estPrincipal: true } });
    await db.StockNiveau.create({ varianteId: tshirt.id, depotId: depot.id, quantite: 10 });
    const res = await awa.post('/commandes', {
      clientNom: 'Club',
      'lignes[0][varianteId]': tshirt.id,
      'lignes[0][quantite]': '3',
      'lignes[0][prixUnitaire]': '5000',
    });
    const id = Number(res.headers.location.split('/').pop());
    await awa.post(`/commandes/${id}/statut`, { statut: 'PRETE' });
    expect((await db.StockNiveau.findOne({ where: { varianteId: tshirt.id, depotId: depot.id } })).quantite).toBe(10);
    await awa.post(`/commandes/${id}/statut`, { statut: 'LIVREE' });
    const niveau = await db.StockNiveau.findOne({ where: { varianteId: tshirt.id, depotId: depot.id } });
    expect(niveau.quantite).toBe(7);
    const c = await commande(id);
    expect(c.stockConsomme).toBe(true);
    const mvt = await db.MouvementStock.findOne({ where: { reference: c.numero } });
    expect(mvt.type).toBe('VENTE');
    expect(mvt.quantite).toBe(-3);
    // Livraison à crédit permise
    expect(c.statutPaiement()).toBe('NON_PAYEE');
  });
});

describe('Dépenses', () => {
  const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('fake-png-content')]);

  async function postMultipart(user, fields, file) {
    const page = await user.agent.get('/depenses/nouvelle');
    let req = user.agent.post('/depenses').field('_csrf', csrfFrom(page.text));
    for (const [k, v] of Object.entries(fields)) req = req.field(k, String(v));
    if (file) req = req.attach('justificatif', file.buffer, file.name);
    return req;
  }

  test('dépense payée depuis la caisse, avec justificatif', async () => {
    const conso = await db.CategorieDepense.findOne({ where: { code: 'CONSO' } });
    const res = await postMultipart(
      awa,
      { source: 'CAISSE', categorieId: conso.id, libelle: 'Papier A4', montant: '3000', modePaiementId: especes },
      { buffer: PNG, name: 'recu.png' },
    );
    expect(res.status).toBe(302);
    const d = await db.Depense.findOne({ where: { libelle: 'Papier A4' } });
    expect(d.numero).toMatch(/^DEP-SP-\d{4}-00001$/);
    expect(d.source).toBe('CAISSE');
    expect(d.justificatifType).toBe('image/png');
    expect(fs.existsSync(cheminJustificatif(d))).toBe(true);
    const m = await db.Mouvement.findByPk(d.mouvementId);
    expect(m.type).toBe('DEPENSE');
    expect(m.montant).toBe(3000);

    const img = await awa.agent.get(`/depenses/${d.id}/justificatif`);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toContain('image/png');
    // Moussa (autre caissier) n'y a pas accès
    expect((await moussa.agent.get(`/depenses/${d.id}/justificatif`)).status).toBe(404);
  });

  test('refuse un fichier déguisé et les espèces insuffisantes', async () => {
    const conso = await db.CategorieDepense.findOne({ where: { code: 'CONSO' } });
    const faux = await postMultipart(
      awa,
      { source: 'CAISSE', categorieId: conso.id, libelle: 'Encre', montant: '100', modePaiementId: especes },
      { buffer: Buffer.from('<script>alert(1)</script>'), name: 'recu.png' },
    );
    expect(faux.status).toBe(422);
    expect(faux.text).toContain('Format accepté');
    const tropCher = await postMultipart(awa, {
      source: 'CAISSE',
      categorieId: conso.id,
      libelle: 'Encre',
      montant: '9000000',
      modePaiementId: especes,
    });
    expect(tropCher.status).toBe(422);
    expect(tropCher.text).toContain('Espèces insuffisantes');
  });

  test('CSRF exigé aussi sur le formulaire avec fichier', async () => {
    const res = await awa.agent.post('/depenses').field('libelle', 'x').attach('justificatif', PNG, 'a.png');
    expect(res.status).toBe(403);
  });

  test('dépense hors caisse sans caisse ouverte, annulable par son auteur', async () => {
    const loyer = await db.CategorieDepense.findOne({ where: { code: 'LOYER' } });
    const res = await postMultipart(moussa, {
      source: 'HORS_CAISSE',
      categorieId: loyer.id,
      libelle: 'Loyer novembre',
      montant: '150000',
      modePaiementId: wave,
    });
    expect(res.status).toBe(302);
    const d = await db.Depense.findOne({ where: { libelle: 'Loyer novembre' } });
    expect(d.mouvementId).toBeNull();
    expect(d.siteId).toBe(siteId);
    await moussa.post(`/depenses/${d.id}/annuler`, { motif: 'Doublon' });
    expect((await d.reload()).statut).toBe('ANNULEE');
  });

  test('annuler une dépense de caisse contre-passe le mouvement', async () => {
    const d = await db.Depense.findOne({ where: { libelle: 'Papier A4' } });
    await awa.post(`/depenses/${d.id}/annuler`, { motif: 'Erreur' });
    expect((await d.reload()).statut).toBe('ANNULEE');
    const m = await db.Mouvement.findByPk(d.mouvementId);
    expect(m.annule).toBe(true);
  });

  test('la dépense rapide de la caisse crée aussi une dépense « Divers »', async () => {
    await awa.post('/caisse/mouvements', { type: 'DEPENSE', montant: '500', modePaiementId: especes, motif: 'Eau' });
    const d = await db.Depense.findOne({ where: { libelle: 'Eau' }, include: ['categorie'] });
    expect(d.categorie.code).toBe('DIVERS');
    expect(d.source).toBe('CAISSE');
  });

  test('liste filtrée, totaux par catégorie ; catégories réservées à l’admin', async () => {
    const list = await awa.agent.get('/depenses');
    expect(list.status).toBe(200);
    expect(list.text).toContain('Eau');
    expect(list.text).not.toContain('Loyer novembre');
    expect(list.text).toContain('Par catégorie');
    expect((await awa.agent.get('/depenses/categories')).status).toBe(403);
    const papier = await db.Depense.findOne({ where: { libelle: 'Papier A4' } });
    const show = await awa.agent.get(`/depenses/${papier.id}`);
    expect(show.status).toBe(200);
    expect(show.text).toContain(papier.numero);
    expect((await awa.agent.get('/depenses/nouvelle')).text).toContain('Depuis ma caisse');
  });
});
