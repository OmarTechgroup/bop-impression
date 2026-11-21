const { request, createApp, db, resetDb, createUser, login, csrfFrom, ADMIN, ROLES } = require('./helpers');

let siteId;
beforeAll(async () => {
  ({ siteId } = await resetDb());
});

describe('Connexion', () => {
  test('une page protégée redirige vers /login avec la cible', async () => {
    const res = await request(createApp()).get('/admin/caisses');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login?next=%2Fadmin%2Fcaisses');
  });

  test('connexion par e-mail puis redirection vers la page demandée', async () => {
    const app = createApp();
    const agent = request.agent(app);
    const page = await agent.get('/login?next=/admin/journal');
    const res = await agent
      .post('/login')
      .type('form')
      .send({ _csrf: csrfFrom(page.text), identifiant: ADMIN.email, password: ADMIN.password, next: '/admin/journal' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/journal');
    const home = await agent.get('/');
    expect(home.status).toBe(200);
    expect(home.text).toContain('Bonjour Awa');
  });

  test('connexion par téléphone, espaces acceptés', async () => {
    await createUser({ siteId, telephone: '771234567', password: 'Caisse-123' });
    const { res } = await login(createApp(), '77 123 45 67', 'Caisse-123');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/');
  });

  test('mauvais mot de passe : 401, message générique et trace dans le journal', async () => {
    const { res } = await login(createApp(), ADMIN.email, 'faux');
    expect(res.status).toBe(401);
    expect(res.text).toContain('Identifiant ou mot de passe incorrect');
    const log = await db.AuditLog.findOne({ where: { action: 'auth.login_failed' }, order: [['id', 'DESC']] });
    expect(log).not.toBeNull();
    expect(JSON.stringify(log.apres)).not.toContain('faux');
  });

  test('identifiant inconnu : même message', async () => {
    const { res } = await login(createApp(), 'personne@test.sn', 'x');
    expect(res.status).toBe(401);
    expect(res.text).toContain('Identifiant ou mot de passe incorrect');
  });

  test('un compte désactivé ne peut pas se connecter', async () => {
    await createUser({ siteId, email: 'off@test.sn', password: 'Secret-123', actif: false });
    const { res } = await login(createApp(), 'off@test.sn', 'Secret-123');
    expect(res.status).toBe(401);
    expect(res.text).toContain('désactivé');
  });

  test('la redirection après connexion refuse les URL externes', async () => {
    const agent = request.agent(createApp());
    const page = await agent.get('/login');
    const res = await agent
      .post('/login')
      .type('form')
      .send({ _csrf: csrfFrom(page.text), identifiant: ADMIN.email, password: ADMIN.password, next: '//evil.com' });
    expect(res.headers.location).toBe('/');
  });

  test('la session change d’identifiant à la connexion', async () => {
    const agent = request.agent(createApp());
    const page = await agent.get('/login');
    const before = page.headers['set-cookie'][0].split(';')[0];
    const res = await agent
      .post('/login')
      .type('form')
      .send({ _csrf: csrfFrom(page.text), identifiant: ADMIN.email, password: ADMIN.password });
    const after = res.headers['set-cookie'][0].split(';')[0];
    expect(after).not.toBe(before);
  });

  test('déconnexion : la session est détruite', async () => {
    const { agent, post } = await login(createApp(), ADMIN.email, ADMIN.password);
    const out = await post('/logout');
    expect(out.headers.location).toBe('/login');
    const res = await agent.get('/');
    expect(res.status).toBe(302);
  });
});

describe('Mot de passe provisoire', () => {
  test('changement obligatoire avant tout accès, puis accès normal', async () => {
    await createUser({ siteId, email: 'nouveau@test.sn', password: 'Provisoire-1', mustChangePassword: true });
    const { agent, res } = await login(createApp(), 'nouveau@test.sn', 'Provisoire-1');
    expect(res.headers.location).toBe('/compte/mot-de-passe');
    expect((await agent.get('/')).headers.location).toBe('/compte/mot-de-passe');

    const form = await agent.get('/compte/mot-de-passe');
    const bad = await agent
      .post('/compte/mot-de-passe')
      .type('form')
      .send({ _csrf: csrfFrom(form.text), current: 'Provisoire-1', nouveau: 'court', confirmation: 'court' });
    expect(bad.status).toBe(422);
    expect(bad.text).toContain('8 caractères minimum');

    const ok = await agent
      .post('/compte/mot-de-passe')
      .type('form')
      .send({
        _csrf: csrfFrom(form.text),
        current: 'Provisoire-1',
        nouveau: 'Mon-nouveau-mdp',
        confirmation: 'Mon-nouveau-mdp',
      });
    expect(ok.headers.location).toBe('/');
    expect((await agent.get('/caisse')).status).toBe(200);

    const relog = await login(createApp(), 'nouveau@test.sn', 'Mon-nouveau-mdp');
    expect(relog.res.headers.location).toBe('/');
  });
});

describe('Droits', () => {
  test('un caissier ne voit pas l’administration et reçoit 403', async () => {
    await createUser({ siteId, email: 'caissier@test.sn', password: 'Secret-123', role: ROLES.CAISSIER });
    const { agent } = await login(createApp(), 'caissier@test.sn', 'Secret-123');
    const home = await agent.get('/');
    expect(home.text).not.toContain('href="/admin"');
    expect((await agent.get('/admin/caisses')).status).toBe(403);
    expect((await agent.get('/admin/utilisateurs')).status).toBe(403);
  });

  test('un gérant accède aux caisses et au journal, pas aux utilisateurs ni aux sites', async () => {
    await createUser({ siteId, email: 'gerant@test.sn', password: 'Secret-123', role: ROLES.GERANT });
    const { agent } = await login(createApp(), 'gerant@test.sn', 'Secret-123');
    expect((await agent.get('/admin/caisses')).status).toBe(200);
    expect((await agent.get('/admin/journal')).status).toBe(200);
    expect((await agent.get('/admin/utilisateurs')).status).toBe(403);
    expect((await agent.get('/admin/sites')).status).toBe(403);
    expect((await agent.get('/admin')).headers.location).toBe('/admin/caisses');
  });
});
