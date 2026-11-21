const { request, createApp, resetDb, login, ADMIN } = require('./helpers');

beforeAll(resetDb);

describe('Socle HTTP', () => {
  test('GET /health répond 200 quand la base est joignable', async () => {
    const res = await request(createApp({ checkDb: async () => {} })).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'up' });
  });

  test('GET /health répond 503 quand la base est injoignable', async () => {
    const app = createApp({
      checkDb: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    const res = await request(app).get('/health');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: 'degraded', db: 'down' });
  });

  test('la page de connexion contient le manifeste PWA et le logo', async () => {
    const res = await request(createApp()).get('/login');
    expect(res.status).toBe(200);
    expect(res.text).toContain('rel="manifest"');
    expect(res.text).toContain('/img/logo-bop');
  });

  test('les en-têtes de sécurité sont présents', async () => {
    const res = await request(createApp()).get('/login');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  test('un formulaire sans jeton CSRF est refusé (403)', async () => {
    const res = await request(createApp()).post('/login').type('form').send({ identifiant: 'x', password: 'y' });
    expect(res.status).toBe(403);
  });

  test('le Service Worker est servi sans cache', async () => {
    const res = await request(createApp()).get('/sw.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  test('le cookie de session est httpOnly et sameSite', async () => {
    const res = await request(createApp()).get('/login');
    const cookie = (res.headers['set-cookie'] || []).join(';');
    expect(cookie).toMatch(/bop\.sid=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  test('une adresse inconnue renvoie 404 une fois connecté', async () => {
    const { agent } = await login(createApp(), ADMIN.email, ADMIN.password);
    const res = await agent.get('/nexiste-pas');
    expect(res.status).toBe(404);
    expect(res.text).toContain('Page introuvable');
  });
});
