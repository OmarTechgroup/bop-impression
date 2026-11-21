const { createApp, db, resetDb, createUser, login, ROLES } = require('./helpers');
const { importerCatalogue } = require('../src/services/catalogueImport.service');

let awa;
let gerant;
let especes;
let flyers;

beforeAll(async () => {
  const { siteId } = await resetDb();
  await importerCatalogue();
  const app = createApp();
  const caisse = await db.Caisse.findOne({ where: { code: 'C1' } });
  const u = await createUser({ siteId, email: 'awa@test.sn', prenom: 'Awa', nom: 'Diop' });
  await createUser({ siteId, email: 'gerant@test.sn', prenom: 'Gora', role: ROLES.GERANT });
  await caisse.addCaissier(u);
  awa = await login(app, 'awa@test.sn', 'Secret-123');
  gerant = await login(app, 'gerant@test.sn', 'Secret-123');
  especes = (await db.ModePaiement.findOne({ where: { code: 'ESPECES' } })).id;
  flyers = (await db.Variante.findOne({ where: { reference: 'FLYERS-A5' } })).id;
  await awa.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '25000' });
});

describe('Écrans mobiles (maquettes)', () => {
  test('menu du bas selon le rôle, page « Plus »', async () => {
    const caissier = await awa.agent.get('/caisse');
    expect(caissier.text).toMatch(/href="\/clients"[^>]*>[\s\S]*?Clients/);
    expect(caissier.text).toContain('href="/plus"');
    const g = await gerant.agent.get('/');
    expect(g.text).toMatch(/href="\/"[^>]*>[\s\S]*?Accueil/);
    const plus = await awa.agent.get('/plus');
    expect(plus.status).toBe(200);
    expect(plus.text).toContain('Se déconnecter');
    expect(plus.text).toContain('Ma caisse');
  });

  test('écran de caisse : salutation, actions, à livrer, derniers mouvements', async () => {
    const date = new Date().toISOString().slice(0, 10);
    const r = await awa.post('/commandes', {
      clientNom: 'Association Jàmm',
      'lignes[0][varianteId]': flyers,
      'lignes[0][quantite]': '1',
      'lignes[0][prixUnitaire]': '80000',
      dateLivraison: date,
      acompte: '20000',
      modePaiementId: especes,
    });
    expect(r.status).toBe(302);
    const page = await awa.agent.get('/caisse');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Bonjour Awa');
    for (const a of ['Encaisser', 'Dépense', 'Ma semaine', 'Clôturer']) expect(page.text).toContain(a);
    expect(page.text).toContain("À livrer aujourd'hui");
    expect(page.text).toContain('Association Jàmm');
    expect(page.text).toContain('60 000'); // reste à payer
    expect(page.text).toContain('Derniers mouvements');
    // Les 5 dernières commandes, leur état et l'encaissement direct
    expect(page.text).toContain('Mes dernières commandes');
    expect(page.text).toContain('Voir toutes mes commandes');
    expect(page.text).toMatch(/href="\/commandes\/\d+\/paiement"[^>]*>[\s\S]*?Encaisser 60 000/);
    expect(page.text).toContain('Acompte');
  });

  test('mouvement sur sa propre page ; erreur renvoyée sur cette page ; liste complète', async () => {
    const form = await awa.agent.get('/caisse/mouvement?type=DEPENSE');
    expect(form.status).toBe(200);
    expect(form.text).toMatch(/value="DEPENSE"\s+class="sr-only"\s+checked/);
    const ko = await awa.post('/caisse/mouvements', {
      type: 'DEPENSE',
      montant: '0',
      modePaiementId: especes,
      motif: 'x',
    });
    expect(ko.headers.location).toBe('/caisse/mouvement');
    const ok = await awa.post('/caisse/mouvements', {
      type: 'DEPENSE',
      montant: '1500',
      modePaiementId: especes,
      motif: 'Transport',
    });
    expect(ok.headers.location).toBe('/caisse');
    const liste = await awa.agent.get('/caisse/mouvements');
    expect(liste.text).toContain('Transport');
    expect(liste.text).toContain('Annuler ce mouvement');
  });

  test('écran de paiement : anneau, montants rapides, retour sur l’écran après encaissement', async () => {
    const c = await db.Commande.findOne({ where: { clientNom: 'Association Jàmm' } });
    const page = await awa.agent.get(`/commandes/${c.id}/paiement`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('25 % payé');
    expect(page.text).toContain('Solder tout');
    expect(page.text).toContain('Encaisser <span data-montant-txt>60 000</span> F');
    const res = await awa.post(`/commandes/${c.id}/paiements`, {
      montant: '60000',
      modePaiementId: especes,
      retour: 'paiement',
    });
    expect(res.headers.location).toBe(`/commandes/${c.id}/paiement`);
    const apres = await awa.agent.get(`/commandes/${c.id}/paiement`);
    expect(apres.text).toContain('Commande entièrement payée');
    expect(apres.text).toMatch(/Reçu REC-/);
    expect(apres.text).toContain('Voir la facture');
    // Valeur de retour inconnue : retour à la fiche
    const autre = await db.Commande.create({ ...c.get(), id: undefined, numero: 'CMD-X-1', montantPaye: 0 });
    const r2 = await awa.post(`/commandes/${autre.id}/paiements`, {
      montant: '1000',
      modePaiementId: especes,
      retour: '//evil',
    });
    expect(r2.headers.location).toBe(`/commandes/${autre.id}`);
  });

  test('nouvelle commande : étapes, pied total / reste, en-tête secondaire sans menu du bas', async () => {
    const page = await awa.agent.get('/commandes/nouvelle');
    expect(page.status).toBe(200);
    expect(page.text).toContain('1 · Client');
    expect(page.text).toContain('3 · Paiement');
    expect(page.text).toContain('data-reste');
    expect(page.text).toContain('data-qte-step');
    expect(page.text).toContain('aria-label="Retour"');
    expect(page.text).not.toContain('aria-label="Navigation mobile"');
  });

  test('clôture : théorique, compté, écart et bouton fixe', async () => {
    const page = await awa.agent.get('/caisse/cloture');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Théorique espèces');
    expect(page.text).toContain('data-compte');
    expect(page.text).toContain('Clôturer la caisse');
    expect(page.text).toContain('Session de');
  });
});
