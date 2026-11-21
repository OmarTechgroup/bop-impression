'use strict';

const { bootstrap } = require('../../services/bootstrap.service');

/**
 * Données de référence ajoutées après la première installation (catégories de dépense, modes de paiement).
 * Idempotent : ne crée que ce qui manque, ne touche à rien d'existant.
 */
module.exports = {
  async up() {
    await bootstrap({});
  },

  async down() {
    // Données de référence : pas de suppression automatique.
  },
};
