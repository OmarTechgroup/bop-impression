'use strict';

/** Sprint 1 : sites, dépôts, utilisateurs, caisses, affectations, journal d'audit. */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { INTEGER, STRING, TEXT, BOOLEAN, DECIMAL, DATE, ENUM, JSON } = Sequelize;
    const timestamps = {
      created_at: { type: DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
      updated_at: { type: DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    };
    const fk = (table, onDelete = 'RESTRICT') => ({
      references: { model: table, key: 'id' },
      onUpdate: 'CASCADE',
      onDelete,
    });

    await queryInterface.createTable('sites', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      code: { type: STRING(10), allowNull: false, unique: true },
      nom: { type: STRING(120), allowNull: false },
      adresse: { type: STRING(255) },
      telephone: { type: STRING(40) },
      email: { type: STRING(160) },
      ninea: { type: STRING(40) },
      rccm: { type: STRING(60) },
      pied_facture: { type: TEXT },
      tva_active: { type: BOOLEAN, allowNull: false, defaultValue: false },
      tva_taux: { type: DECIMAL(5, 2), allowNull: false, defaultValue: 18 },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      ...timestamps,
    });

    await queryInterface.createTable('depots', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      site_id: { type: INTEGER, allowNull: false, ...fk('sites') },
      code: { type: STRING(20), allowNull: false },
      nom: { type: STRING(120), allowNull: false },
      est_principal: { type: BOOLEAN, allowNull: false, defaultValue: false },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      ...timestamps,
    });
    await queryInterface.addIndex('depots', ['site_id', 'code'], { unique: true, name: 'depots_site_code_uq' });

    await queryInterface.createTable('users', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      prenom: { type: STRING(80), allowNull: false },
      nom: { type: STRING(80), allowNull: false },
      email: { type: STRING(160), unique: true },
      telephone: { type: STRING(30), unique: true },
      password_hash: { type: STRING(100), allowNull: false },
      role: { type: ENUM('ADMIN', 'GERANT', 'CAISSIER'), allowNull: false, defaultValue: 'CAISSIER' },
      site_id: { type: INTEGER, allowNull: true, ...fk('sites', 'SET NULL') },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      must_change_password: { type: BOOLEAN, allowNull: false, defaultValue: true },
      last_login_at: { type: DATE },
      ...timestamps,
    });

    await queryInterface.createTable('caisses', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      site_id: { type: INTEGER, allowNull: false, ...fk('sites') },
      code: { type: STRING(20), allowNull: false },
      libelle: { type: STRING(120), allowNull: false },
      plafond_especes: { type: INTEGER, allowNull: false, defaultValue: 0 },
      seuil_ecart: { type: INTEGER, allowNull: false, defaultValue: 1000 },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      ...timestamps,
    });
    await queryInterface.addIndex('caisses', ['site_id', 'code'], { unique: true, name: 'caisses_site_code_uq' });

    await queryInterface.createTable('caisse_users', {
      caisse_id: { type: INTEGER, allowNull: false, primaryKey: true, ...fk('caisses', 'CASCADE') },
      user_id: { type: INTEGER, allowNull: false, primaryKey: true, ...fk('users', 'CASCADE') },
      created_at: timestamps.created_at,
    });

    await queryInterface.createTable('audit_logs', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      user_id: { type: INTEGER, ...fk('users', 'SET NULL') },
      site_id: { type: INTEGER, ...fk('sites', 'SET NULL') },
      action: { type: STRING(60), allowNull: false },
      entite: { type: STRING(60) },
      entite_id: { type: INTEGER },
      avant: { type: JSON },
      apres: { type: JSON },
      ip: { type: STRING(64) },
      user_agent: { type: STRING(255) },
      created_at: timestamps.created_at,
    });
    await queryInterface.addIndex('audit_logs', ['created_at']);
    await queryInterface.addIndex('audit_logs', ['action']);
    await queryInterface.addIndex('audit_logs', ['site_id']);
    await queryInterface.addIndex('audit_logs', ['user_id']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('audit_logs');
    await queryInterface.dropTable('caisse_users');
    await queryInterface.dropTable('caisses');
    await queryInterface.dropTable('users');
    await queryInterface.dropTable('depots');
    await queryInterface.dropTable('sites');
  },
};
