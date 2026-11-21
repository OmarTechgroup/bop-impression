const bcrypt = require('bcryptjs');
const { ROLES } = require('../config/permissions');

const BCRYPT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;

module.exports = (sequelize, DataTypes) => {
  const User = sequelize.define(
    'User',
    {
      prenom: { type: DataTypes.STRING(80), allowNull: false },
      nom: { type: DataTypes.STRING(80), allowNull: false },
      email: { type: DataTypes.STRING(160), unique: true },
      telephone: { type: DataTypes.STRING(30), unique: true },
      passwordHash: { type: DataTypes.STRING(100), allowNull: false },
      role: { type: DataTypes.ENUM(...Object.values(ROLES)), allowNull: false, defaultValue: ROLES.CAISSIER },
      siteId: { type: DataTypes.INTEGER, allowNull: true, comment: 'NULL pour un administrateur (tous les sites)' },
      actif: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      mustChangePassword: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      lastLoginAt: { type: DataTypes.DATE },
    },
    {
      tableName: 'users',
      defaultScope: { attributes: { exclude: ['passwordHash'] } },
      scopes: { withPassword: { attributes: { include: ['passwordHash'] } } },
    },
  );

  User.associate = (db) => {
    User.belongsTo(db.Site, { as: 'site', foreignKey: 'siteId' });
    User.belongsToMany(db.Caisse, {
      through: db.CaisseUser,
      as: 'caisses',
      foreignKey: 'userId',
      otherKey: 'caisseId',
    });
  };

  User.hashPassword = (plain) => bcrypt.hash(plain, BCRYPT_ROUNDS);

  User.prototype.checkPassword = function checkPassword(plain) {
    if (!this.passwordHash) throw new Error('passwordHash non chargé : utiliser User.scope("withPassword")');
    return bcrypt.compare(plain, this.passwordHash);
  };

  User.prototype.fullName = function fullName() {
    return `${this.prenom} ${this.nom}`.trim();
  };

  User.prototype.initials = function initials() {
    return `${(this.prenom || '?')[0]}${(this.nom || '')[0] || ''}`.toUpperCase();
  };

  /** Données minimales stockées en session (jamais le hash). */
  User.prototype.toSession = function toSession() {
    return { id: this.id };
  };

  return User;
};
