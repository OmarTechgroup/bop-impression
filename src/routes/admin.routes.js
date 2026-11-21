const express = require('express');
const { requirePermission } = require('../middlewares/auth');
const { can } = require('../config/permissions');
const users = require('../controllers/admin/users.controller');
const sites = require('../controllers/admin/sites.controller');
const caisses = require('../controllers/admin/caisses.controller');
const audit = require('../controllers/admin/audit.controller');
const caisseOps = require('../controllers/caisse.controller');

/** Onglets de l'administration, filtrés selon les droits. */
const SECTIONS = [
  { href: '/admin/utilisateurs', label: 'Utilisateurs', permission: 'users.manage' },
  { href: '/admin/sites', label: 'Sites & dépôts', permission: 'sites.manage' },
  { href: '/admin/caisses', label: 'Caisses', permission: 'caisses.manage' },
  { href: '/admin/sessions', label: 'Sessions de caisse', permission: 'sessions.view' },
  { href: '/admin/journal', label: 'Journal', permission: 'audit.view' },
];

function createAdminRouter() {
  const router = express.Router();

  const anyAdmin = ['users.manage', 'sites.manage', 'caisses.manage', 'sessions.view', 'audit.view'];
  router.use(requirePermission(...anyAdmin), (req, res, next) => {
    res.locals.adminSections = SECTIONS.filter((s) => can(req.user, s.permission));
    next();
  });

  // Identifiants numériques uniquement (sinon 404).
  for (const name of ['id', 'depotId']) {
    router.param(name, (req, res, next, value) =>
      /^\d+$/.test(value) ? next() : res.status(404).render('errors/404', { pageTitle: 'Page introuvable' }),
    );
  }

  router.get('/', (req, res) => res.redirect(res.locals.adminSections[0].href));

  const u = requirePermission('users.manage');
  router.get('/utilisateurs', u, users.index);
  router.get('/utilisateurs/nouveau', u, users.newForm);
  router.post('/utilisateurs', u, users.create);
  router.get('/utilisateurs/:id', u, users.editForm);
  router.post('/utilisateurs/:id', u, users.update);
  router.post('/utilisateurs/:id/statut', u, users.toggle);
  router.post('/utilisateurs/:id/mot-de-passe', u, users.resetPassword);

  const s = requirePermission('sites.manage');
  router.get('/sites', s, sites.index);
  router.get('/sites/nouveau', s, sites.newForm);
  router.post('/sites', s, sites.create);
  router.get('/sites/:id', s, sites.editForm);
  router.post('/sites/:id', s, sites.update);
  router.post('/sites/:id/depots', s, sites.createDepot);
  router.post('/sites/:id/depots/:depotId', s, sites.updateDepot);

  const c = requirePermission('caisses.manage');
  router.get('/caisses', c, caisses.index);
  router.get('/caisses/nouvelle', c, caisses.newForm);
  router.post('/caisses', c, caisses.create);
  router.get('/caisses/:id', c, caisses.editForm);
  router.post('/caisses/:id', c, caisses.update);
  router.post('/caisses/:id/statut', c, caisses.toggle);

  router.get('/sessions', requirePermission('sessions.view'), caisseOps.listSessions);
  router.get('/journal', requirePermission('audit.view'), audit.index);

  return router;
}

module.exports = { createAdminRouter };
