'use strict';

const { importerCatalogue } = require('../../services/catalogueImport.service');

/** Grille de prix BOP Impression (idempotent). */
module.exports = {
  async up() {
    const stats = await importerCatalogue();
    console.log(
      `Catalogue : ${stats.categories} catégories, ${stats.produits} prestations, ${stats.variantes} variantes, ${stats.options} options ajoutées.`,
    );
  },
  async down() {},
};
