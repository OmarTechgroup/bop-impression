const express = require('express');
const { requirePermission } = require('../middlewares/auth');
const caisse = require('../controllers/caisse.controller');

function createCaisseRouter() {
  const router = express.Router();
  router.param('caisseId', (req, res, next, v) =>
    /^\d+$/.test(v) ? next() : res.status(404).render('errors/404', { pageTitle: 'Page introuvable' }),
  );
  router.param('id', (req, res, next, v) =>
    /^\d+$/.test(v) ? next() : res.status(404).render('errors/404', { pageTitle: 'Page introuvable' }),
  );

  const op = requirePermission('caisse.operate');
  router.get('/', op, caisse.home);
  router.get('/ouvrir/:caisseId', op, caisse.openForm);
  router.post('/ouvrir/:caisseId', op, caisse.open);
  router.get('/semaine', op, caisse.weekReport);
  router.get('/mouvement', op, caisse.movementForm);
  router.get('/mouvements', op, caisse.movements);
  router.post('/mouvements', op, caisse.addMovement);
  router.post('/mouvements/:id/annuler', op, caisse.cancelMovement);
  router.get('/cloture', op, caisse.closeForm);
  router.post('/cloture', op, caisse.close);

  router.get('/sessions/:id', caisse.show);
  router.get('/sessions/:id/ticket', caisse.ticket);
  router.post('/sessions/:id/valider', requirePermission('sessions.validate'), caisse.validate);
  return router;
}

module.exports = { createCaisseRouter };
