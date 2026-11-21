const { createApp, db, resetDb, createUser, login, ADMIN, ROLES } = require('./helpers');
const service = require('../src/services/caisse.service');

let siteId;
let caisse;
let awa;
let app;

beforeAll(async () => {
  ({ siteId } = await resetDb());
  app = createApp();
  caisse = await db.Caisse.findOne({ where: { code: 'C1' } });
  const user = await createUser({ siteId, email: 'awa@test.sn', password: 'Secret-123', prenom: 'Awa', nom: 'Diop' });
  await caisse.addCaissier(user);
  awa = await login(app, 'awa@test.sn', 'Secret-123');
});

const modeId = async (code) => (await db.ModePaiement.findOne({ where: { code } })).id;

describe('Comptage', () => {
  test('total par coupure, champs vides ignorés', () => {
    const { total, detail } = service.lireComptage({ B10000: '2', B500: '1', P500: '3', P25: '', P5: '0' });
    expect(total).toBe(20000 + 500 + 1500);
    expect(detail).toEqual({ B10000: 2, B500: 1, P500: 3 });
  });

  test('quantité invalide refusée', () => {
    expect(() => service.lireComptage({ B1000: '-1' })).toThrow(service.CaisseError);
    expect(() => service.lireComptage({ B1000: '1.5' })).toThrow(service.CaisseError);
  });
});

describe('Cycle de caisse complet', () => {
  test('un caissier non affecté ne peut pas ouvrir la caisse', async () => {
    await createUser({ siteId, email: 'moussa@test.sn', password: 'Secret-123' });
    const moussa = await login(app, 'moussa@test.sn', 'Secret-123');
    const page = await moussa.agent.get('/caisse');
    expect(page.text).toContain('Aucune caisse ne vous est affectée');
    expect((await moussa.agent.get(`/caisse/ouvrir/${caisse.id}`)).status).toBe(404);
    const res = await moussa.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '1000' });
    expect(res.status).toBe(403);
  });

  test('ouverture avec comptage du fond', async () => {
    const res = await awa.post(`/caisse/ouvrir/${caisse.id}`, {
      saisie: 'comptage',
      comptage: { B10000: '2', B5000: '1' },
    });
    expect(res.headers.location).toBe('/caisse');
    const session = await db.SessionCaisse.findOne({
      where: { userOuvertId: (await db.User.findOne({ where: { email: 'awa@test.sn' } })).id },
    });
    expect(session.fondInitial).toBe(25000);
    expect(session.comptageOuverture).toEqual({ B10000: 2, B5000: 1 });
    const page = await awa.agent.get('/caisse');
    expect(page.text).toContain('25 000');
  });

  test('une seconde ouverture de la même caisse est refusée', async () => {
    const gerant = await createUser({ siteId, email: 'g@test.sn', password: 'Secret-123', role: ROLES.GERANT });
    await caisse.addCaissier(gerant);
    const g = await login(app, 'g@test.sn', 'Secret-123');
    await g.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '0' });
    expect(await db.SessionCaisse.count({ where: { caisseOuverteId: caisse.id } })).toBe(1);
  });

  test('encaissements, dépense et refus d’une sortie supérieure aux espèces', async () => {
    const especes = await modeId('ESPECES');
    const wave = await modeId('WAVE');
    expect(
      (await awa.post('/caisse/mouvements', { type: 'ENCAISSEMENT', montant: '35 000', modePaiementId: especes }))
        .status,
    ).toBe(302);
    await awa.post('/caisse/mouvements', {
      type: 'ENCAISSEMENT',
      montant: '20000',
      modePaiementId: wave,
      reference: 'TX-1',
    });
    await awa.post('/caisse/mouvements', {
      type: 'DEPENSE',
      montant: '6000',
      modePaiementId: especes,
      motif: 'Transport',
    });

    // Dépense sans motif
    await awa.post('/caisse/mouvements', { type: 'DEPENSE', montant: '1000', modePaiementId: especes });
    // Retrait supérieur aux espèces (25 000 + 35 000 − 6 000 = 54 000)
    await awa.post('/caisse/mouvements', { type: 'RETRAIT', montant: '60000', motif: 'Coffre' });

    const session = await db.SessionCaisse.findOne({ where: { caisseOuverteId: caisse.id } });
    const calc = await service.etat(session);
    expect(calc.especesTheoriques).toBe(54000);
    expect(calc.totalEncaisse).toBe(55000);
    expect(calc.encaisse.map((e) => [e.code, e.montant])).toEqual([
      ['ESPECES', 35000],
      ['WAVE', 20000],
    ]);
    expect(calc.mouvements).toHaveLength(3);
  });

  test('annulation par contre-passation, une seule fois', async () => {
    const session = await db.SessionCaisse.findOne({ where: { caisseOuverteId: caisse.id } });
    const wave = await db.Mouvement.findOne({ where: { sessionId: session.id, reference: 'TX-1' } });
    await awa.post(`/caisse/mouvements/${wave.id}/annuler`, { motif: 'Doublon' });
    await awa.post(`/caisse/mouvements/${wave.id}/annuler`, { motif: 'Encore' });
    await wave.reload();
    expect(wave.annule).toBe(true);
    expect(await db.Mouvement.count({ where: { type: 'ANNULATION', mouvementAnnuleId: wave.id } })).toBe(1);
    const calc = await service.etat(session);
    expect(calc.totalEncaisse).toBe(35000);
    expect(calc.especesTheoriques).toBe(54000);
    await expect(wave.destroy()).rejects.toThrow('ne peut pas être supprimé');
  });

  test('clôture avec écart hors seuil : justification exigée, puis statut « à valider »', async () => {
    const refused = await awa.post('/caisse/cloture', { saisie: 'global', reel: '52 000', fondLaisse: '25000' });
    expect(refused.headers.location).toBe('/caisse/cloture');
    const session = await db.SessionCaisse.findOne({ where: { caisseOuverteId: caisse.id } });
    expect(session.statut).toBe('OUVERTE');

    const res = await awa.post('/caisse/cloture', {
      saisie: 'comptage',
      comptage: { B10000: '5', B1000: '2' },
      justification: 'Monnaie rendue en trop',
      fondLaisse: '25 000',
    });
    expect(res.headers.location).toBe(`/caisse/sessions/${session.id}`);
    await session.reload();
    expect(session.statut).toBe('CLOTUREE');
    expect(session.reelEspeces).toBe(52000);
    expect(session.ecart).toBe(-2000);
    expect(session.caisseOuverteId).toBeNull();
    expect(session.fondLaisse).toBe(25000);
  });

  test('plus aucune écriture possible sur la session clôturée', async () => {
    const res = await awa.post('/caisse/mouvements', {
      type: 'ENCAISSEMENT',
      montant: '1000',
      modePaiementId: await modeId('ESPECES'),
    });
    expect(res.headers.location).toBe('/caisse');
    const session = await db.SessionCaisse.findOne({ where: { caisseId: caisse.id }, order: [['id', 'DESC']] });
    expect(await db.Mouvement.count({ where: { sessionId: session.id } })).toBe(4);
  });

  test('le caissier ne peut pas valider ; le gérant du site valide', async () => {
    const session = await db.SessionCaisse.findOne({ where: { caisseId: caisse.id }, order: [['id', 'DESC']] });
    expect((await awa.post(`/caisse/sessions/${session.id}/valider`)).status).toBe(403);

    const admin = await login(app, ADMIN.email, ADMIN.password);
    const list = await admin.agent.get('/admin/sessions');
    expect(list.text).toContain('attend');
    const detail = await admin.agent.get(`/caisse/sessions/${session.id}`);
    expect(detail.text).toContain('Valider la clôture');
    await admin.post(`/caisse/sessions/${session.id}/valider`);
    await session.reload();
    expect(session.statut).toBe('VALIDEE');
    expect(await db.AuditLog.count({ where: { action: 'caisse.validated', entiteId: session.id } })).toBe(1);
  });

  test('le ticket est imprimable et le fond laissé est proposé à la réouverture', async () => {
    const session = await db.SessionCaisse.findOne({ where: { caisseId: caisse.id }, order: [['id', 'DESC']] });
    const ticket = await awa.agent.get(`/caisse/sessions/${session.id}/ticket`);
    expect(ticket.status).toBe(200);
    expect(ticket.text).toContain('Ticket de clôture');
    expect(ticket.text).toContain('Monnaie rendue en trop');
    const form = await awa.agent.get(`/caisse/ouvrir/${caisse.id}`);
    expect(form.text).toContain('Fond laissé à la dernière clôture');
    expect(form.text).toContain('25 000');
  });

  test('clôture dans le seuil : validée automatiquement', async () => {
    await awa.post(`/caisse/ouvrir/${caisse.id}`, { saisie: 'global', fond: '10000' });
    await awa.post('/caisse/cloture', { saisie: 'global', reel: '9 500', fondLaisse: '0' });
    const session = await db.SessionCaisse.findOne({ where: { caisseId: caisse.id }, order: [['id', 'DESC']] });
    expect(session.statut).toBe('VALIDEE');
    expect(session.ecart).toBe(-500);
  });

  test('un gérant d’un autre site ne voit pas la session (404)', async () => {
    const other = await db.Site.create({ code: 'XX', nom: 'Autre' });
    await createUser({ siteId: other.id, email: 'g2@test.sn', password: 'Secret-123', role: ROLES.GERANT });
    const g2 = await login(app, 'g2@test.sn', 'Secret-123');
    const session = await db.SessionCaisse.findOne({ where: { caisseId: caisse.id } });
    expect((await g2.agent.get(`/caisse/sessions/${session.id}`)).status).toBe(404);
    const list = await g2.agent.get('/admin/sessions');
    expect(list.text).toContain('Aucune session');
  });
});
