'use strict';

/** Sprint 7 : devis / factures / reçus, notifications, appareils FCM. */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { INTEGER, STRING, DATE, ENUM, JSON } = Sequelize;
    const now = { type: DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };
    const fk = (table, onDelete = 'RESTRICT') => ({
      references: { model: table, key: 'id' },
      onUpdate: 'CASCADE',
      onDelete,
    });

    await queryInterface.createTable('documents', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      type: { type: ENUM('DEVIS', 'FACTURE', 'RECU'), allowNull: false },
      numero: { type: STRING(30), allowNull: false, unique: true },
      site_id: { type: INTEGER, allowNull: false, ...fk('sites') },
      commande_id: { type: INTEGER, allowNull: false, ...fk('commandes') },
      paiement_id: { type: INTEGER, unique: true, ...fk('commande_paiements', 'SET NULL') },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      montant: { type: INTEGER, allowNull: false },
      contenu: { type: JSON, allowNull: false },
      statut: { type: ENUM('EMIS', 'ANNULE'), allowNull: false, defaultValue: 'EMIS' },
      remplace_par_id: { type: INTEGER, ...fk('documents', 'SET NULL') },
      motif_annulation: { type: STRING(255) },
      jeton: { type: STRING(64), allowNull: false, unique: true },
      jeton_expire_le: { type: DATE, allowNull: false },
      created_at: now,
    });
    await queryInterface.addIndex('documents', ['commande_id']);
    await queryInterface.addIndex('documents', ['site_id', 'type', 'created_at']);

    await queryInterface.createTable('notifications', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      user_id: { type: INTEGER, allowNull: false, ...fk('users', 'CASCADE') },
      type: { type: STRING(40), allowNull: false },
      titre: { type: STRING(120), allowNull: false },
      corps: { type: STRING(255) },
      url: { type: STRING(255) },
      lu_le: { type: DATE },
      created_at: now,
    });
    await queryInterface.addIndex('notifications', ['user_id', 'lu_le']);

    await queryInterface.createTable('appareils', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      user_id: { type: INTEGER, allowNull: false, ...fk('users', 'CASCADE') },
      jeton: { type: STRING(512), allowNull: false },
      empreinte: { type: STRING(64), allowNull: false, unique: true },
      user_agent: { type: STRING(255) },
      vu_le: { type: DATE, allowNull: false },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('appareils', ['user_id']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('appareils');
    await queryInterface.dropTable('notifications');
    await queryInterface.dropTable('documents');
  },
};
