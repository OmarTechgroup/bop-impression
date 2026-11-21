const express = require('express');
const { requirePermission } = require('../middlewares/auth');
const s = require('../controllers/stock.controller');

function createStockRouter() {
  const router = express.Router();
  router.param('id', (req, res, next, v) =>
    /^\d+$/.test(v) ? next() : res.status(404).render('errors/404', { pageTitle: 'Page introuvable' }),
  );
  const view = requirePermission('stock.view');
  const manage = requirePermission('stock.manage');
  const catalogue = requirePermission('catalogue.manage');

  router.get('/', view, s.index);
  router.get('/historique', view, s.historique);
  router.get('/transferts', view, s.transferts);

  router.get('/entree', manage, s.entreeForm);
  router.post('/entree', manage, s.saveEntree);
  router.get('/sortie', manage, s.sortieForm);
  router.post('/sortie', manage, s.saveSortie);
  router.post('/seuils', manage, s.saveSeuil);
  router.get('/transferts/nouveau', manage, s.transfertForm);
  router.post('/transferts', manage, s.createTransfert);
  router.post('/transferts/:id/recevoir', manage, s.recevoirTransfert);
  router.post('/transferts/:id/annuler', manage, s.annulerTransfert);
  router.get('/inventaire', manage, s.inventaireForm);
  router.post('/inventaire', manage, s.saveInventaire);
  router.get('/inventaires/:id', view, s.showInventaire);

  router.get('/nomenclature', catalogue, s.nomenclature);
  router.post('/nomenclature', catalogue, s.saveNomenclature);
  return router;
}

module.exports = { createStockRouter };
