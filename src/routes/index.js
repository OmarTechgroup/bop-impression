const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../controllers/auth.controller');
const { requireAuth, enforcePasswordChange, requirePermission } = require('../middlewares/auth');
const { createAdminRouter } = require('./admin.routes');
const { createCaisseRouter } = require('./caisse.routes');
const { createCatalogueRouter } = require('./catalogue.routes');
const { createStockRouter } = require('./stock.routes');
const { createClientsRouter, createCommandesRouter } = require('./commandes.routes');
const { createDepensesRouter } = require('./depenses.routes');
const documents = require('../controllers/documents.controller');
const notifications = require('../controllers/notifications.controller');
const rapports = require('../controllers/rapports.controller');
const compta = require('../controllers/compta.controller');
const { nonLues } = require('../services/notification.service');
const { can } = require('../config/permissions');

/** Liens de partage publics : limités pour décourager toute tentative d'énumération. */
const shareLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

/** 10 tentatives de connexion par IP et par quart d'heure. */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (req, res) =>
    res.status(429).render('pages/auth/login', {
      layout: 'layouts/auth',
      pageTitle: 'Connexion',
      values: { identifiant: req.body.identifiant },
      errors: { _form: 'Trop de tentatives. Réessayez dans quelques minutes.' },
      next: '/',
    }),
});

function createRouter({ checkDb }) {
  const router = express.Router();

  // --- Public ---
  router.get('/health', async (req, res) => {
    let db = 'skipped';
    if (checkDb) {
      try {
        await checkDb();
        db = 'up';
      } catch {
        db = 'down';
      }
    }
    const ok = db !== 'down';
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', db, uptime: Math.round(process.uptime()) });
  });
  router.get('/offline', (req, res) => res.render('pages/offline', { pageTitle: 'Hors ligne' }));
  router.get('/login', auth.showLogin);
  router.post('/login', loginLimiter, auth.login);
  router.get('/d/:jeton', shareLimiter, documents.publicPdf);

  // --- Authentifié ---
  router.use(requireAuth, enforcePasswordChange);
  // Compteur de la cloche (pages HTML uniquement).
  router.use(async (req, res, next) => {
    if (req.method === 'GET') res.locals.notifNonLues = await nonLues(req.user);
    next();
  });
  router.post('/logout', auth.logout);
  router.get('/compte', auth.showAccount);
  router.get('/plus', (req, res) => res.render('pages/plus', { pageTitle: 'Menu' }));
  router.get('/compte/mot-de-passe', auth.showPassword);
  router.post('/compte/mot-de-passe', auth.changePassword);

  // Accueil : tableau de bord (gérant, admin) ; l'employé arrive directement sur sa caisse.
  router.get('/', (req, res, next) =>
    can(req.user, 'dashboard.view') ? rapports.dashboard(req, res, next) : res.redirect('/caisse'),
  );
  router.get('/rapports', requirePermission('rapports.view'), rapports.index);
  router.get('/rapports/pdf', requirePermission('rapports.view'), rapports.pdf);
  router.get('/comptabilite', requirePermission('compta.view'), compta.index);
  router.get('/comptabilite/journal.csv', requirePermission('compta.view'), compta.exportJournal);
  router.get('/comptabilite/balance.csv', requirePermission('compta.view'), compta.exportBalance);
  router.get('/comptabilite/resultat.pdf', requirePermission('compta.view'), compta.resultatPdf);

  router.use('/caisse', createCaisseRouter());
  router.use('/catalogue', createCatalogueRouter());
  router.use('/stock', createStockRouter());
  router.use('/clients', createClientsRouter());
  router.use('/commandes', createCommandesRouter());
  router.use('/depenses', createDepensesRouter());

  router.get('/documents', requirePermission('commandes.manage'), documents.index);
  router.get('/documents/:id/pdf', requirePermission('commandes.manage'), (req, res, next) =>
    /^\d+$/.test(req.params.id)
      ? documents.showPdf(req, res, next)
      : res.status(404).render('errors/404', { pageTitle: 'Page introuvable' }),
  );

  router.get('/notifications', notifications.index);
  router.post('/notifications/lues', notifications.markAllRead);
  router.get('/notifications/:id', notifications.open);
  router.post('/notifications/appareils', notifications.registerDevice);
  router.post('/notifications/appareils/retirer', notifications.unregisterDevice);
  router.use('/admin', createAdminRouter());

  return router;
}

module.exports = { createRouter };
