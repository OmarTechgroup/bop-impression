const { createApp, db, resetDb, createUser, login, ADMIN, ROLES } = require('./helpers');

let siteId;
let admin;
beforeAll(async () => {
  ({ siteId } = await resetDb());
  admin = await login(createApp(), ADMIN.email, ADMIN.password);
});

describe('Données initiales', () => {
  test('site principal, dépôt principal, caisse 1 et admin existent (idempotent)', async () => {
    const { bootstrap } = require('../src/services/bootstrap.service');
    await bootstrap({ adminEmail: ADMIN.email });
    expect(await db.Site.count()).toBe(1);
    expect(await db.Depot.count({ where: { estPrincipal: true } })).toBe(1);
    expect(await db.Caisse.count()).toBe(1);
    expect(await db.User.count({ where: { role: ROLES.ADMIN } })).toBe(1);
  });
});

describe('Utilisateurs', () => {
  test('création d’un caissier : mot de passe provisoire affiché une fois, hash jamais journalisé', async () => {
    const res = await admin.post('/admin/utilisateurs', {
      prenom: 'Moussa',
      nom: 'Sarr',
      telephone: '78 111 22 33',
      role: 'CAISSIER',
      siteId,
    });
    expect(res.status).toBe(302);
    const list = await admin.agent.get('/admin/utilisateurs');
    expect(list.text).toContain('Moussa Sarr');
    expect(list.text).toMatch(/Mot de passe provisoire/);
    const again = await admin.agent.get('/admin/utilisateurs');
    expect(again.text).not.toContain('affiché une seule fois, à transmettre');

    const user = await db.User.findOne({ where: { telephone: '781112233' } });
    expect(user.mustChangePassword).toBe(true);
    const log = await db.AuditLog.findOne({ where: { action: 'user.created', entiteId: user.id } });
    expect(JSON.stringify(log.apres)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });

  test('un caissier sans site est refusé', async () => {
    const res = await admin.post('/admin/utilisateurs', {
      prenom: 'A',
      nom: 'B',
      email: 'ab@test.sn',
      role: 'CAISSIER',
    });
    expect(res.status).toBe(422);
    expect(res.text).toContain('doit être rattaché à un site');
  });

  test('e-mail déjà utilisé : erreur sur le champ', async () => {
    const res = await admin.post('/admin/utilisateurs', { prenom: 'A', nom: 'B', email: ADMIN.email, role: 'ADMIN' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('déjà utilisé');
  });

  test('l’admin ne peut pas se désactiver lui-même', async () => {
    const me = await db.User.findOne({ where: { email: ADMIN.email } });
    await admin.post(`/admin/utilisateurs/${me.id}/statut`);
    await me.reload();
    expect(me.actif).toBe(true);
  });

  test('désactiver un utilisateur coupe sa session en cours', async () => {
    await createUser({ siteId, email: 'actif@test.sn', password: 'Secret-123' });
    const victim = await login(createApp(), 'actif@test.sn', 'Secret-123');
    expect((await victim.agent.get('/compte')).status).toBe(200);
    const u = await db.User.findOne({ where: { email: 'actif@test.sn' } });
    await admin.post(`/admin/utilisateurs/${u.id}/statut`);
    expect((await victim.agent.get('/compte')).status).toBe(302);
  });

  test('réinitialisation du mot de passe : changement obligatoire ensuite', async () => {
    const u = await createUser({ siteId, email: 'reset@test.sn' });
    const res = await admin.post(`/admin/utilisateurs/${u.id}/mot-de-passe`);
    expect(res.status).toBe(302);
    await u.reload();
    expect(u.mustChangePassword).toBe(true);
  });
});

describe('Sites et dépôts', () => {
  let newSiteId;
  test('créer un site crée aussi son dépôt principal', async () => {
    const res = await admin.post('/admin/sites', { code: 'dkr', nom: 'Dakar Plateau' });
    expect(res.status).toBe(302);
    const site = await db.Site.findOne({ where: { code: 'DKR' } });
    newSiteId = site.id;
    expect(await db.Depot.count({ where: { siteId: site.id, estPrincipal: true } })).toBe(1);
    expect(site.tvaActive).toBe(false);
  });

  test('code de site en double refusé', async () => {
    const res = await admin.post('/admin/sites', { code: 'DKR', nom: 'Doublon' });
    expect(res.status).toBe(422);
    expect(res.text).toContain('existe déjà');
  });

  test('un seul dépôt principal par site', async () => {
    await admin.post(`/admin/sites/${newSiteId}/depots`, { code: 'D2', nom: 'Dépôt atelier', estPrincipal: 'on' });
    const principals = await db.Depot.findAll({ where: { siteId: newSiteId, estPrincipal: true } });
    expect(principals).toHaveLength(1);
    expect(principals[0].code).toBe('D2');
  });

  test('le dépôt principal ne peut pas être désactivé', async () => {
    const principal = await db.Depot.findOne({ where: { siteId: newSiteId, estPrincipal: true } });
    await admin.post(`/admin/sites/${newSiteId}/depots/${principal.id}`, { action: 'toggle' });
    await principal.reload();
    expect(principal.actif).toBe(true);
  });
});

describe('Caisses', () => {
  test('créer une caisse et y affecter un caissier du site', async () => {
    const caissier = await createUser({ siteId, prenom: 'Awa', nom: 'Diop' });
    const res = await admin.post('/admin/caisses', {
      siteId,
      code: 'c2',
      libelle: 'Caisse 2 · Atelier',
      plafondEspeces: '150 000',
      seuilEcart: '1 000',
      caissierIds: [String(caissier.id)],
    });
    expect(res.status).toBe(302);
    const caisse = await db.Caisse.findOne({ where: { code: 'C2' }, include: ['caissiers'] });
    expect(caisse.plafondEspeces).toBe(150000);
    expect(caisse.caissiers.map((u) => u.id)).toEqual([caissier.id]);
  });

  test('impossible d’affecter quelqu’un d’un autre site', async () => {
    const other = await db.Site.create({ code: 'AUT', nom: 'Autre site' });
    const stranger = await createUser({ siteId: other.id });
    const res = await admin.post('/admin/caisses', {
      siteId,
      code: 'C3',
      libelle: 'Caisse 3',
      caissierIds: String(stranger.id),
    });
    expect(res.status).toBe(422);
    expect(await db.Caisse.count({ where: { code: 'C3' } })).toBe(0);
  });

  test('un gérant ne voit ni ne modifie les caisses d’un autre site (404)', async () => {
    const other = await db.Site.create({ code: 'GER', nom: 'Site du gérant' });
    await createUser({ siteId: other.id, email: 'gerant2@test.sn', password: 'Secret-123', role: ROLES.GERANT });
    const gerant = await login(createApp(), 'gerant2@test.sn', 'Secret-123');
    const foreign = await db.Caisse.findOne({ where: { siteId } });

    const list = await gerant.agent.get('/admin/caisses');
    expect(list.text).not.toContain(foreign.libelle);
    expect((await gerant.agent.get(`/admin/caisses/${foreign.id}`)).status).toBe(404);
    const res = await gerant.post(`/admin/caisses/${foreign.id}`, { code: 'X', libelle: 'Piratée' });
    expect(res.status).toBe(404);
    await foreign.reload();
    expect(foreign.libelle).not.toBe('Piratée');

    const created = await gerant.post('/admin/caisses', { siteId, code: 'G1', libelle: 'Caisse gérant' });
    expect(created.status).toBe(302);
    const caisse = await db.Caisse.findOne({ where: { code: 'G1' } });
    expect(caisse.siteId).toBe(other.id);
  });
});

describe('Journal', () => {
  test('les opérations apparaissent dans le journal et se filtrent', async () => {
    const res = await admin.agent.get('/admin/journal?groupe=caisse.');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Caisse créée');
    expect(res.text).not.toContain('Utilisateur créé');
  });

  test('un identifiant non numérique renvoie 404', async () => {
    expect((await admin.agent.get('/admin/caisses/abc')).status).toBe(404);
  });
});
