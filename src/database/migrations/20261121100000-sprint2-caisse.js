'use strict';

/** Sprint 2 : modes de paiement, sessions de caisse, mouvements. */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { INTEGER, STRING, TEXT, BOOLEAN, DATE, ENUM, JSON } = Sequelize;
    const now = { type: DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };
    const fk = (table, onDelete = 'RESTRICT') => ({
      references: { model: table, key: 'id' },
      onUpdate: 'CASCADE',
      onDelete,
    });

    await queryInterface.createTable('modes_paiement', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      code: { type: STRING(20), allowNull: false, unique: true },
      libelle: { type: STRING(60), allowNull: false },
      est_especes: { type: BOOLEAN, allowNull: false, defaultValue: false },
      ordre: { type: INTEGER, allowNull: false, defaultValue: 0 },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      created_at: now,
      updated_at: now,
    });

    await queryInterface.createTable('sessions_caisse', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      caisse_id: { type: INTEGER, allowNull: false, ...fk('caisses') },
      site_id: { type: INTEGER, allowNull: false, ...fk('sites') },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      statut: { type: ENUM('OUVERTE', 'CLOTUREE', 'VALIDEE'), allowNull: false, defaultValue: 'OUVERTE' },
      fond_initial: { type: INTEGER, allowNull: false, defaultValue: 0 },
      comptage_ouverture: { type: JSON },
      ouvert_le: { type: DATE, allowNull: false },
      cloture_le: { type: DATE },
      cloture_par_id: { type: INTEGER, ...fk('users', 'SET NULL') },
      theorique_especes: { type: INTEGER },
      reel_especes: { type: INTEGER },
      ecart: { type: INTEGER },
      justification: { type: TEXT },
      comptage_cloture: { type: JSON },
      recap_modes: { type: JSON },
      fond_laisse: { type: INTEGER },
      valide_par_id: { type: INTEGER, ...fk('users', 'SET NULL') },
      valide_le: { type: DATE },
      caisse_ouverte_id: { type: INTEGER, unique: true },
      user_ouvert_id: { type: INTEGER, unique: true },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('sessions_caisse', ['caisse_id', 'ouvert_le']);
    await queryInterface.addIndex('sessions_caisse', ['statut']);

    await queryInterface.createTable('mouvements', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      session_id: { type: INTEGER, allowNull: false, ...fk('sessions_caisse') },
      type: { type: ENUM('ENCAISSEMENT', 'APPORT', 'RETRAIT', 'DEPENSE', 'ANNULATION'), allowNull: false },
      sens: { type: INTEGER, allowNull: false },
      montant: { type: INTEGER, allowNull: false },
      mode_paiement_id: { type: INTEGER, allowNull: false, ...fk('modes_paiement') },
      est_especes: { type: BOOLEAN, allowNull: false },
      motif: { type: STRING(255) },
      reference: { type: STRING(80) },
      mouvement_annule_id: { type: INTEGER, unique: true, ...fk('mouvements') },
      annule: { type: BOOLEAN, allowNull: false, defaultValue: false },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      created_at: now,
    });
    await queryInterface.addIndex('mouvements', ['session_id']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('mouvements');
    await queryInterface.dropTable('sessions_caisse');
    await queryInterface.dropTable('modes_paiement');
  },
};
