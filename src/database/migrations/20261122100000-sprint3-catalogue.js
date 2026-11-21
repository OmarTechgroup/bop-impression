'use strict';

/** Sprint 3 : catalogue (catégories, prestations, variantes, options). */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { INTEGER, STRING, TEXT, BOOLEAN, DATE, ENUM } = Sequelize;
    const now = { type: DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };
    const fk = (table) => ({ references: { model: table, key: 'id' }, onUpdate: 'CASCADE', onDelete: 'RESTRICT' });

    await queryInterface.createTable('categories', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      nom: { type: STRING(80), allowNull: false, unique: true },
      ordre: { type: INTEGER, allowNull: false, defaultValue: 0 },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      created_at: now,
      updated_at: now,
    });

    await queryInterface.createTable('produits', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      categorie_id: { type: INTEGER, allowNull: false, ...fk('categories') },
      nom: { type: STRING(120), allowNull: false },
      description: { type: TEXT },
      mode_tarif: { type: ENUM('UNITE', 'LOT', 'M2'), allowNull: false, defaultValue: 'UNITE' },
      unite: { type: STRING(30), allowNull: false, defaultValue: 'pièce' },
      quantite_lot: { type: INTEGER },
      suivi_stock: { type: BOOLEAN, allowNull: false, defaultValue: false },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('produits', ['categorie_id', 'nom'], {
      unique: true,
      name: 'produits_categorie_nom_uq',
    });

    await queryInterface.createTable('variantes', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      produit_id: { type: INTEGER, allowNull: false, ...fk('produits') },
      libelle: { type: STRING(80), allowNull: false, defaultValue: 'Standard' },
      reference: { type: STRING(40), allowNull: false, unique: true },
      prix_client: { type: INTEGER, allowNull: false },
      prix_revendeur: { type: INTEGER },
      cout_revient: { type: INTEGER },
      ordre: { type: INTEGER, allowNull: false, defaultValue: 0 },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('variantes', ['produit_id']);

    await queryInterface.createTable('options_produit', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      produit_id: { type: INTEGER, allowNull: false, ...fk('produits') },
      libelle: { type: STRING(80), allowNull: false },
      supplement_client: { type: INTEGER, allowNull: false, defaultValue: 0 },
      supplement_revendeur: { type: INTEGER },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('options_produit', ['produit_id']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('options_produit');
    await queryInterface.dropTable('variantes');
    await queryInterface.dropTable('produits');
    await queryInterface.dropTable('categories');
  },
};
