'use strict';

/** Sprint 5 : clients, compteurs de numérotation, commandes, lignes, historique. */
module.exports = {
  async up(queryInterface, Sequelize) {
    const { INTEGER, STRING, TEXT, BOOLEAN, DATE, DATEONLY, DOUBLE, ENUM, JSON } = Sequelize;
    const now = { type: DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') };
    const fk = (table, onDelete = 'RESTRICT') => ({
      references: { model: table, key: 'id' },
      onUpdate: 'CASCADE',
      onDelete,
    });

    await queryInterface.createTable('clients', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      nom: { type: STRING(160), allowNull: false },
      telephone: { type: STRING(30) },
      email: { type: STRING(160) },
      adresse: { type: STRING(255) },
      type: { type: ENUM('PARTICULIER', 'REVENDEUR'), allowNull: false, defaultValue: 'PARTICULIER' },
      notes: { type: TEXT },
      owner_id: { type: INTEGER, allowNull: false, ...fk('users') },
      site_id: { type: INTEGER, allowNull: false, ...fk('sites') },
      actif: { type: BOOLEAN, allowNull: false, defaultValue: true },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('clients', ['owner_id']);
    await queryInterface.addIndex('clients', ['site_id']);
    await queryInterface.addIndex('clients', ['telephone']);

    await queryInterface.createTable('sequences', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      site_id: { type: INTEGER, allowNull: false, ...fk('sites') },
      type: { type: STRING(10), allowNull: false },
      annee: { type: INTEGER, allowNull: false },
      valeur: { type: INTEGER, allowNull: false, defaultValue: 0 },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addIndex('sequences', ['site_id', 'type', 'annee'], { unique: true, name: 'sequences_uq' });

    await queryInterface.createTable('commandes', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      numero: { type: STRING(30), allowNull: false, unique: true },
      site_id: { type: INTEGER, allowNull: false, ...fk('sites') },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      caisse_id: { type: INTEGER, ...fk('caisses', 'SET NULL') },
      client_id: { type: INTEGER, ...fk('clients', 'SET NULL') },
      client_nom: { type: STRING(160), allowNull: false },
      client_telephone: { type: STRING(30) },
      type_client: { type: ENUM('PARTICULIER', 'REVENDEUR'), allowNull: false, defaultValue: 'PARTICULIER' },
      statut: { type: ENUM('EN_COURS', 'PRETE', 'LIVREE', 'ANNULEE'), allowNull: false, defaultValue: 'EN_COURS' },
      date_livraison: { type: DATEONLY },
      notes: { type: TEXT },
      total: { type: INTEGER, allowNull: false, defaultValue: 0 },
      total_base: { type: INTEGER, allowNull: false, defaultValue: 0 },
      created_at: now,
      updated_at: now,
    });
    for (const cols of [['site_id', 'created_at'], ['user_id'], ['caisse_id'], ['client_id'], ['statut']]) {
      await queryInterface.addIndex('commandes', cols);
    }

    await queryInterface.createTable('commande_lignes', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      commande_id: { type: INTEGER, allowNull: false, ...fk('commandes', 'CASCADE') },
      variante_id: { type: INTEGER, ...fk('variantes', 'SET NULL') },
      designation: { type: STRING(200), allowNull: false },
      mode_tarif: { type: ENUM('UNITE', 'LOT', 'M2'), allowNull: false },
      unite: { type: STRING(30), allowNull: false },
      quantite: { type: INTEGER, allowNull: false },
      largeur: { type: DOUBLE },
      hauteur: { type: DOUBLE },
      unite_mesure: { type: ENUM('m', 'cm') },
      surface: { type: DOUBLE },
      prix_base: { type: INTEGER },
      prix_unitaire: { type: INTEGER, allowNull: false },
      options: { type: JSON },
      montant_options: { type: INTEGER, allowNull: false, defaultValue: 0 },
      total: { type: INTEGER, allowNull: false },
      ordre: { type: INTEGER, allowNull: false, defaultValue: 0 },
      created_at: now,
    });
    await queryInterface.addIndex('commande_lignes', ['commande_id']);
    await queryInterface.addIndex('commande_lignes', ['variante_id']);

    await queryInterface.createTable('commande_evenements', {
      id: { type: INTEGER, autoIncrement: true, primaryKey: true },
      commande_id: { type: INTEGER, allowNull: false, ...fk('commandes', 'CASCADE') },
      type: { type: STRING(30), allowNull: false },
      de: { type: STRING(20) },
      vers: { type: STRING(20) },
      detail: { type: STRING(255) },
      user_id: { type: INTEGER, allowNull: false, ...fk('users') },
      created_at: now,
    });
    await queryInterface.addIndex('commande_evenements', ['commande_id']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('commande_evenements');
    await queryInterface.dropTable('commande_lignes');
    await queryInterface.dropTable('commandes');
    await queryInterface.dropTable('sequences');
    await queryInterface.dropTable('clients');
  },
};
