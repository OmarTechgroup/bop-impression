'use strict';

/** Sprint 6 : paiements de commande, remboursements, dépenses. */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { INTEGER, STRING, BOOLEAN, DATE, DATEONLY, ENUM } = Sequelize;
    const now = { type: DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };
    const fk = (table, onDelete = 'RESTRICT') => ({
      references: { model: table, key: 'id' },
      onUpdate: 'CASCADE',
      onDelete,
    });

    await queryInterface.changeColumn('mouvements', 'type', {
      type: ENUM('ENCAISSEMENT', 'APPORT', 'RETRAIT', 'DEPENSE', 'ANNULATION', 'REMBOURSEMENT'),
      allowNull: false,
    });
    await queryInterface.addColumn('commandes', 'montant_paye', { type: INTEGER, allowNull: false, defaultValue: 0 });
    await queryInterface.addColumn('commandes', 'stock_consomme', {
      type: BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    await queryInterface.createTable('commande_paiements', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      commande_id: { type: INTEGER, allowNull: false, ...fk('commandes') },
      mouvement_id: { type: INTEGER, allowNull: false, unique: true, ...fk('mouvements') },
      session_id: { type: INTEGER, allowNull: false, ...fk('sessions_caisse') },
      sens: { type: INTEGER, allowNull: false },
      montant: { type: INTEGER, allowNull: false },
      mode_paiement_id: { type: INTEGER, allowNull: false, ...fk('modes_paiement') },
      nature: { type: STRING(20), allowNull: false },
      annule: { type: BOOLEAN, allowNull: false, defaultValue: false },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      created_at: now,
    });
    await queryInterface.addIndex('commande_paiements', ['commande_id']);

    await queryInterface.createTable('categories_depense', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      code: { type: STRING(20), allowNull: false, unique: true },
      nom: { type: STRING(80), allowNull: false },
      compte: { type: STRING(10) },
      ordre: { type: INTEGER, allowNull: false, defaultValue: 0 },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      created_at: now,
      updated_at: now,
    });

    await queryInterface.createTable('depenses', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      numero: { type: STRING(30), allowNull: false, unique: true },
      site_id: { type: INTEGER, allowNull: false, ...fk('sites') },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      categorie_id: { type: INTEGER, allowNull: false, ...fk('categories_depense') },
      libelle: { type: STRING(200), allowNull: false },
      fournisseur: { type: STRING(160) },
      montant: { type: INTEGER, allowNull: false },
      date_depense: { type: DATEONLY, allowNull: false },
      source: { type: ENUM('CAISSE', 'HORS_CAISSE'), allowNull: false },
      caisse_id: { type: INTEGER, ...fk('caisses', 'SET NULL') },
      session_id: { type: INTEGER, ...fk('sessions_caisse', 'SET NULL') },
      mouvement_id: { type: INTEGER, unique: true, ...fk('mouvements', 'SET NULL') },
      mode_paiement_id: { type: INTEGER, allowNull: false, ...fk('modes_paiement') },
      justificatif: { type: STRING(120) },
      justificatif_type: { type: STRING(40) },
      statut: { type: ENUM('ACTIVE', 'ANNULEE'), allowNull: false, defaultValue: 'ACTIVE' },
      motif_annulation: { type: STRING(255) },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('depenses', ['site_id', 'date_depense']);
    await queryInterface.addIndex('depenses', ['categorie_id']);
    await queryInterface.addIndex('depenses', ['user_id']);
    await queryInterface.addIndex('depenses', ['caisse_id']);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('depenses');
    await queryInterface.dropTable('categories_depense');
    await queryInterface.dropTable('commande_paiements');
    await queryInterface.removeColumn('commandes', 'stock_consomme');
    await queryInterface.removeColumn('commandes', 'montant_paye');
    await queryInterface.changeColumn('mouvements', 'type', {
      type: Sequelize.ENUM('ENCAISSEMENT', 'APPORT', 'RETRAIT', 'DEPENSE', 'ANNULATION'),
      allowNull: false,
    });
  },
};
