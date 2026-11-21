'use strict';

/** Sprint 4 : stock par dépôt, mouvements, transferts, inventaires, nomenclature. */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { INTEGER, STRING, DATE, ENUM, JSON } = Sequelize;
    const now = { type: DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };
    const fk = (table, onDelete = 'RESTRICT') => ({
      references: { model: table, key: 'id' },
      onUpdate: 'CASCADE',
      onDelete,
    });

    await queryInterface.createTable('stock_niveaux', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      variante_id: { type: INTEGER, allowNull: false, ...fk('variantes') },
      depot_id: { type: INTEGER, allowNull: false, ...fk('depots') },
      quantite: { type: INTEGER, allowNull: false, defaultValue: 0 },
      seuil_alerte: { type: INTEGER, allowNull: false, defaultValue: 0 },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('stock_niveaux', ['variante_id', 'depot_id'], {
      unique: true,
      name: 'stock_variante_depot_uq',
    });

    await queryInterface.createTable('transferts', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      depot_source_id: { type: INTEGER, allowNull: false, ...fk('depots') },
      depot_dest_id: { type: INTEGER, allowNull: false, ...fk('depots') },
      statut: { type: ENUM('EN_COURS', 'RECU', 'ANNULE'), allowNull: false, defaultValue: 'EN_COURS' },
      lignes: { type: JSON, allowNull: false },
      motif: { type: STRING(255) },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      cloture_par_id: { type: INTEGER, ...fk('users', 'SET NULL') },
      cloture_le: { type: DATE },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('transferts', ['statut']);

    await queryInterface.createTable('inventaires', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      depot_id: { type: INTEGER, allowNull: false, ...fk('depots') },
      lignes: { type: JSON, allowNull: false },
      nb_ecarts: { type: INTEGER, allowNull: false, defaultValue: 0 },
      commentaire: { type: STRING(255) },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      created_at: now,
    });

    await queryInterface.createTable('mouvements_stock', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      variante_id: { type: INTEGER, allowNull: false, ...fk('variantes') },
      depot_id: { type: INTEGER, allowNull: false, ...fk('depots') },
      type: {
        type: ENUM('ENTREE', 'SORTIE', 'TRANSFERT_SORTIE', 'TRANSFERT_ENTREE', 'INVENTAIRE', 'VENTE', 'RETOUR_VENTE'),
        allowNull: false,
      },
      quantite: { type: INTEGER, allowNull: false },
      stock_apres: { type: INTEGER, allowNull: false },
      cout_unitaire: { type: INTEGER },
      motif: { type: STRING(255) },
      reference: { type: STRING(80) },
      transfert_id: { type: INTEGER, ...fk('transferts', 'SET NULL') },
      inventaire_id: { type: INTEGER, ...fk('inventaires', 'SET NULL') },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      created_at: now,
    });
    await queryInterface.addIndex('mouvements_stock', ['depot_id', 'created_at']);
    await queryInterface.addIndex('mouvements_stock', ['variante_id']);

    await queryInterface.createTable('composants', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      variante_id: { type: INTEGER, allowNull: false, ...fk('variantes', 'CASCADE') },
      composant_id: { type: INTEGER, allowNull: false, ...fk('variantes') },
      quantite: { type: INTEGER, allowNull: false, defaultValue: 1 },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('composants', ['variante_id', 'composant_id'], {
      unique: true,
      name: 'composants_uq',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('composants');
    await queryInterface.dropTable('mouvements_stock');
    await queryInterface.dropTable('inventaires');
    await queryInterface.dropTable('transferts');
    await queryInterface.dropTable('stock_niveaux');
  },
};
