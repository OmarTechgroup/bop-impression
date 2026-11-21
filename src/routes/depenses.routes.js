const express = require('express');
const { requirePermission } = require('../middlewares/auth');
const depenses = require('../controllers/depenses.controller');

const numericId = (req, res, next, v) =>
  /^\d+$/.test(v) ? next() : res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });

function createDepensesRouter() {
  const router = express.Router();
  router.param('id', numericId);
  router.param('catId', numericId);
  router.use(requirePermission('depenses.manage'));
  router.get('/', depenses.index);
  router.get('/nouvelle', depenses.newForm);
  router.post('/', depenses.create);
  router.get('/categories', requirePermission('depenses.categories'), depenses.categories);
  router.post('/categories', requirePermission('depenses.categories'), depenses.saveCategorie);
  router.post('/categories/:catId', requirePermission('depenses.categories'), depenses.saveCategorie);
  router.get('/:id', depenses.show);
  router.get('/:id/justificatif', depenses.justificatif);
  router.post('/:id/annuler', depenses.cancel);
  return router;
}

module.exports = { createDepensesRouter };
