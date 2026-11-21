const express = require('express');
const { requirePermission } = require('../middlewares/auth');
const clients = require('../controllers/clients.controller');
const commandes = require('../controllers/commandes.controller');

const numericId = (req, res, next, v) =>
  /^\d+$/.test(v) ? next() : res.status(404).render('errors/404', { pageTitle: 'Page introuvable' });

function createClientsRouter() {
  const router = express.Router();
  router.param('id', numericId);
  router.use(requirePermission('clients.manage'));
  router.get('/', clients.index);
  router.get('/nouveau', clients.newForm);
  router.post('/', clients.save);
  router.get('/:id', clients.show);
  router.get('/:id/modifier', clients.editForm);
  router.post('/:id', clients.save);
  router.post('/:id/archiver', clients.archive);
  return router;
}

function createCommandesRouter() {
  const router = express.Router();
  router.param('id', numericId);
  router.use(requirePermission('commandes.manage'));
  router.get('/', commandes.index);
  router.get('/nouvelle', commandes.newForm);
  router.post('/', commandes.create);
  router.get('/:id', commandes.show);
  router.get('/:id/modifier', commandes.editForm);
  router.get('/:id/paiement', commandes.paiementPage);
  router.post('/:id', commandes.update);
  router.post('/:id/statut', commandes.changeStatut);
  router.post('/:id/paiements', commandes.payer);
  router.post('/:id/remboursements', commandes.rembourser);
  router.param('paiementId', numericId);
  router.post('/:id/paiements/:paiementId/annuler', commandes.annulerPaiement);
  router.post('/:id/documents', require('../controllers/documents.controller').emit);
  return router;
}

module.exports = { createClientsRouter, createCommandesRouter };
