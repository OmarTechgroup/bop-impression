const express = require('express');
const { requirePermission } = require('../middlewares/auth');
const c = require('../controllers/catalogue.controller');

function createCatalogueRouter() {
  const router = express.Router();
  router.param('id', (req, res, next, v) =>
    /^\d+$/.test(v) ? next() : res.status(404).render('errors/404', { pageTitle: 'Page introuvable' }),
  );
  const view = requirePermission('catalogue.view');
  const manage = requirePermission('catalogue.manage');

  router.get('/', view, c.index);
  router.get('/api/variantes', view, c.apiVariantes);
  router.get('/categories', manage, c.categories);
  router.post('/categories', manage, c.saveCategorie);
  router.get('/prestations/nouvelle', manage, c.newForm);
  router.post('/prestations', manage, c.save);
  router.get('/prestations/:id', manage, c.editForm);
  router.post('/prestations/:id', manage, c.save);
  return router;
}

module.exports = { createCatalogueRouter };
