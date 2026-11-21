process.env.NODE_ENV = 'test';

const request = require('supertest');
const { createApp } = require('../src/app');
const db = require('../src/models');
const { bootstrap } = require('../src/services/bootstrap.service');
const { ROLES } = require('../src/config/permissions');

const ADMIN = { email: 'admin@test.sn', password: 'Admin-12345' };

/** Base SQLite en mémoire, recréée pour chaque fichier de test. */
async function resetDb() {
  await db.sequelize.sync({ force: true });
  const { siteId } = await bootstrap({
    adminEmail: ADMIN.email,
    adminName: 'Awa Admin',
    adminPassword: ADMIN.password,
  });
  return { siteId };
}

async function createUser({
  role = ROLES.CAISSIER,
  siteId,
  password = 'Secret-123',
  mustChangePassword = false,
  ...rest
}) {
  const n = Math.random().toString(36).slice(2, 8);
  return db.User.create({
    prenom: rest.prenom || 'Test',
    nom: rest.nom || n,
    email: rest.email || `${n}@test.sn`,
    telephone: rest.telephone || null,
    role,
    siteId: role === ROLES.ADMIN ? null : siteId,
    actif: rest.actif ?? true,
    mustChangePassword,
    passwordHash: await db.User.hashPassword(password),
  });
}

function csrfFrom(html) {
  const m = html.match(/name="csrf-token" content="([^"]+)"/) || html.match(/name="_csrf" value="([^"]+)"/);
  if (!m) throw new Error('Jeton CSRF introuvable dans la page');
  return m[1];
}

/** Agent connecté (cookies conservés) + fonction `post` qui ajoute le jeton CSRF. */
async function login(app, identifiant, password) {
  const agent = request.agent(app);
  const page = await agent.get('/login');
  const res = await agent
    .post('/login')
    .type('form')
    .send({ _csrf: csrfFrom(page.text), identifiant, password });
  const post = async (url, body = {}) => {
    const form = await agent.get('/compte');
    return agent
      .post(url)
      .type('form')
      .send({ _csrf: csrfFrom(form.text), ...body });
  };
  return { agent, res, post };
}

module.exports = { request, createApp, db, resetDb, createUser, login, csrfFrom, ADMIN, ROLES };
